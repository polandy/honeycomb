// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { fakeCopy, flushed, SELECTION } from './immich-copy-fixtures.ts'

describe('the move to Nextcloud dialog', () => {
	// spec: IMMICH-008.1, IMMICH-008.5
	it('opens on the selection with the album\'s name as the event, rejects left out and counted', async () => {
		const { copy, registered } = fakeCopy()

		await copy.flow.start('family', SELECTION, 'Summer trip')

		const flow = copy.flow
		expect(registered).toEqual(['immich-copy'])
		expect([flow.open.value, flow.step.value, flow.event.value, flow.target.value]).toEqual([true, 'destination', 'Summer trip', '/Photos'])
		expect([flow.sources.value.sources.length, flow.sources.value.rejected, flow.sources.value.pairs]).toEqual([3, 1, 1])
		expect(flow.waitsFor.value).toBeNull()
	})

	// spec: IMMICH-008.5
	it('waits for an event while the pattern uses it, and for a valid custom pattern', async () => {
		const { copy } = fakeCopy()
		await copy.flow.start('family', SELECTION, null)
		const flow = copy.flow

		expect(flow.waitsFor.value).toBe('event')
		flow.pattern.value = 'keep'
		expect(flow.waitsFor.value).toBeNull()
		flow.pattern.value = 'custom'
		flow.custom.value = '{date:%Y} x.{ext}'
		expect(flow.waitsFor.value).toBe('pattern')
		await flow.toNames()
		expect(flow.step.value).toBe('destination')
	})

	// spec: IMMICH-008.6
	it('lands the trip in the folder of its earliest photo, by month with the switch off', async () => {
		const { copy } = fakeCopy()
		await copy.flow.start('family', SELECTION, 'Summer trip')

		expect(copy.flow.landing.value).toEqual([{ folder: '2026/07_July/Summer-trip', count: 3 }])
		copy.flow.keepEventTogether.value = false
		expect(copy.flow.landing.value).toEqual([{ folder: '2026/07_July/Summer-trip', count: 1 }, { folder: '2026/08_August/Summer-trip', count: 2 }])
	})

	// spec: IMMICH-008.11, IMMICH-008.10
	it('asks the target about every picture\'s names, then lets a conflict be skipped', async () => {
		const { copy, checks } = fakeCopy({ answers: (pictures) => pictures.map((_, index) => (index === 1 ? { state: 'conflict', suffix: 2 } : { state: 'new', suffix: null })) })
		await copy.flow.start('family', SELECTION, 'Summer trip')

		await copy.flow.toNames()

		expect(checks[0]!.target).toBe('/Photos')
		expect(checks[0]!.pictures[1]).toEqual({
			folder: '2026/07_July/Summer-trip',
			name: '20260801-090211_Summer-trip_1234',
			files: [{ assetId: 'r', extension: 'RAF', size: 5200, checksum: 'sum-r' }, { assetId: 'j', extension: 'JPG', size: 1200, checksum: 'sum-j' }],
			sidecar: 'RAF.xmp',
		})
		expect(checks[0]!.pictures[2]!.files.map(({ extension }) => extension)).toEqual(['HEIC', 'MOV'])
		expect(copy.flow.step.value).toBe('names')
		expect(copy.flow.plan.value[1]!.shownName).toBe('20260801-090211_Summer-trip_1234-2')
		copy.flow.choose('r', 'skip')
		expect([copy.flow.plan.value[1]!.state, copy.flow.counts.value.photos]).toEqual(['skipped', 2])
		copy.flow.view.value = 'conflicts'
		expect(copy.flow.shown.value.map(({ source }) => source.key)).toEqual(['r'])
		copy.flow.view.value = 'skipped'
		expect(copy.flow.shown.value.map(({ source }) => source.key)).toEqual(['r'])
	})

	// spec: IMMICH-008.32, IMMICH-008.33
	it('sends a picture copied before with its decision, should the earlier copy be gone by then, one copied again as a new copy', async () => {
		const { copy, copies } = fakeCopy({ answers: (pictures) => pictures.map(() => ({ state: 'new', suffix: null, before: 'Old/x.jpg' })) })
		await copy.flow.start('family', SELECTION, 'Summer trip')
		await copy.flow.toNames()
		expect(copy.flow.counts.value.photos).toBe(0)
		copy.flow.copyAgain('p1')

		copy.flow.copy()
		await flushed()

		expect(copies.map(({ before, picture, sidecar }) => [before, picture.sidecar, sidecar !== null])).toEqual([[undefined, null, false], [true, 'RAF.xmp', true], [true, null, false]])
		await copy.flow.start('family', SELECTION, 'Summer trip')
		await copy.flow.toNames()
		expect(copy.flow.counts.value.photos, 'a new dialog forgets Copy again').toBe(0)
	})

	// spec: IMMICH-008.17, IMMICH-008.20
	it('starts the copy with the decision in a new digiKam-first sidecar and remembers the target and pattern', async () => {
		const stored: Record<string, string> = {}
		const { copy, copies } = fakeCopy({ stored })
		await copy.flow.start('family', SELECTION, 'Summer trip')
		copy.flow.target.value = '/Archive'
		await copy.flow.toNames()
		copy.flow.toConfirm()

		copy.flow.copy()
		await flushed()

		expect(copy.flow.open.value).toBe(false)
		expect(copies.map(({ target, picture }) => [target, picture.name, picture.sidecar])).toEqual([
			['/Archive', '20260731-101500_Summer-trip_0123', null],
			['/Archive', '20260801-090211_Summer-trip_1234', 'RAF.xmp'],
			['/Archive', '20260801-183005_Summer-trip_4402', null],
		])
		const xmp = atob(copies[1]!.sidecar!)
		expect(xmp).toContain('<xmp:Rating>4</xmp:Rating>')
		expect(xmp).toContain('<digiKam:PickLabel>3</digiKam:PickLabel>')
		expect(xmp).toContain('<honeycomb:KeepRaw>True</honeycomb:KeepRaw>')
		expect(copy.job.status.value).toBe('done')

		const again = fakeCopy({ stored })
		await again.copy.flow.start('family', SELECTION, null)
		expect([again.copy.flow.target.value, again.copy.flow.pattern.value]).toEqual(['/Archive', 'month'])
	})

	// spec: IMMICH-008.28, IMMICH-008.30
	it('sends an identical JPEG alone with its sidecar to follow, an identical pair with its decision, for a JPEG still owed its sidecar', async () => {
		const { copy, copies } = fakeCopy({ answers: (pictures) => pictures.map(() => ({ state: 'identical', suffix: null })) })
		await copy.flow.start('family', [{ assetId: 'p1', decision: { ...SELECTION[1].decision, keepRaw: false } }, ...SELECTION.slice(1)], 'Summer trip')
		await copy.flow.toNames()

		copy.flow.copy()
		await flushed()

		expect(copies.map(({ picture, sidecar }) => [picture.sidecar, sidecar === null])).toEqual([['jpg.xmp', true], ['RAF.xmp', false], [null, true]])
		expect(copy.job.queue.value!.items[0]!.sidecar).toMatchObject({ extension: 'jpg.xmp', bytes: expect.stringMatching(/^[A-Za-z0-9+/]+=*$/) })
	})

	it('says it could not read the photos when Immich fails, and Back returns step by step', async () => {
		const { copy } = fakeCopy({ factsFail: true })
		await copy.flow.start('family', SELECTION, null)

		expect([copy.flow.failed.value, copy.flow.waitsFor.value]).toEqual([true, 'loading'])
		copy.flow.step.value = 'confirm'
		copy.flow.back()
		expect(copy.flow.step.value).toBe('names')
		copy.flow.back()
		expect(copy.flow.step.value).toBe('destination')
		copy.flow.chooseTarget('Shared/Family')
		expect(copy.flow.target.value).toBe('/Shared/Family')
		copy.flow.close()
		expect(copy.flow.open.value).toBe(false)
	})
})
