// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyNaming } from '../../../src/logic/immich-copy-plan.ts'

import { describe, expect, it } from 'vitest'
import { copySources } from '../../../src/logic/immich-copy-pictures.ts'
import { BY_MONTH_AND_EVENT, copyCounts, landingFolders, planCopies, renderCopies, requestName } from '../../../src/logic/immich-copy-plan.ts'
import { parseNameTemplate } from '../../../src/logic/name-template/parse.ts'
import { factMap, facts, selected } from './immich-copy-fixtures.ts'

/** The naming of the template, the event *Summer trip*, German month names. */
function naming(template = BY_MONTH_AND_EVENT, keepEventTogether = true): CopyNaming {
	const parsed = parseNameTemplate(template)
	if (!parsed.ok) {
		throw new Error(`${template} is no template`)
	}
	return { template: parsed.template, jobCode: 'Summer trip', language: 'de', keepEventTogether }
}

const TRIP = factMap(
	facts('p1', 'PXL_20260731_101500123.jpg', '2026-07-31T10:15:00'),
	facts('p2', 'DSCF1234.RAF', '2026-08-01T09:02:11', { model: 'X-T5' }),
	facts('p3', 'DSCF1234.JPG', '2026-08-01T09:02:11', { model: 'X-T5' }),
	facts('p4', 'PXL_20260802_083000901.jpg', '2026-08-02T08:30:00'),
)

/** The trip's pictures rendered. */
function trip(keepEventTogether = true, picks: Parameters<typeof selected> = ['p1', 'p2', 'p3', 'p4']) {
	return renderCopies(copySources(selected(...picks), TRIP, { motion: true, rejects: false }).sources, naming(BY_MONTH_AND_EVENT, keepEventTogether))
}

describe('renderCopies', () => {
	// spec: IMMICH-008.4, IMMICH-008.7
	it('names by month and event: the month in the user\'s language, the event sanitised, a phone\'s stamp trimmed to 4 digits', () => {
		const [first] = trip()

		expect([first!.folder, first!.name, first!.extensions]).toEqual(['2026/07_Juli/Summer-trip', '20260731-101500_Summer-trip_0123', ['jpg']])
	})

	// spec: IMMICH-008.6
	it('keeps an event across a month boundary in the folder of its earliest photo, each name by its own time', () => {
		const rendered = trip()

		expect(rendered.map(({ folder, name }) => `${folder}/${name}`)).toEqual([
			'2026/07_Juli/Summer-trip/20260731-101500_Summer-trip_0123',
			'2026/07_Juli/Summer-trip/20260801-090211_Summer-trip_1234',
			'2026/07_Juli/Summer-trip/20260802-083000_Summer-trip_0901',
		])
	})

	// spec: IMMICH-008.6
	it('splits the event by month with the switch off', () => {
		expect(trip(false).map(({ folder }) => folder)).toEqual(['2026/07_Juli/Summer-trip', '2026/08_August/Summer-trip', '2026/08_August/Summer-trip'])
	})

	// spec: IMMICH-008.8
	it('names both members of a pair as one, the RAW\'s extension first', () => {
		const pair = trip()[1]!

		expect([pair.extensions, pair.source.pair]).toEqual([['RAF', 'JPG'], true])
	})

	// spec: IMMICH-008.10
	it('gives the later of two pictures with the same name in this copy the suffix 2, and 3 to a third', () => {
		const phones = factMap(
			facts('a', 'IMG_0123.JPG', '2026-07-31T10:15:00', { model: 'iPhone 15' }),
			facts('b', 'PXL_0123.JPG', '2026-07-31T10:15:00'),
			facts('c', 'X_0123.JPG', '2026-07-31T10:15:00', { model: 'X' }),
		)
		const rendered = renderCopies(copySources(selected('a', 'b', 'c'), phones, { motion: true, rejects: false }).sources, naming())

		expect(rendered.map(requestName)).toEqual(['20260731-101500_Summer-trip_0123', '20260731-101500_Summer-trip_0123-2', '20260731-101500_Summer-trip_0123-3'])
	})

	// spec: IMMICH-008.17
	it('plans a sidecar named after the first member only for a picture with a decision to carry', () => {
		const known = factMap(facts('a', 'A_0001.jpg', '2026-07-31T10:00:00'), facts('b', 'B_0002.jpg', '2026-07-31T10:00:01'), facts('c', 'C_0003.jpg', '2026-07-31T10:00:02'))
		const sources = copySources(selected(['a', { rating: 3 }], 'b', ['c', { colourLabel: 'green' }]), known, { motion: true, rejects: false }).sources

		expect(renderCopies(sources, naming()).map(({ sidecar }) => sidecar)).toEqual(['jpg.xmp', null, 'jpg.xmp'])
	})

	it('renders nothing for no picture', () => {
		expect(renderCopies([], naming())).toEqual([])
	})
})

describe('planCopies', () => {
	// spec: IMMICH-008.10
	it('marks new, same name in this copy, identical, a conflict with its suffix, and a skipped conflict', () => {
		const phones = factMap(
			facts('a', 'IMG_0001.JPG', '2026-07-31T10:00:00'),
			facts('b', 'IMG_0002.JPG', '2026-07-31T10:00:01'),
			facts('c', 'IMG_0003.JPG', '2026-07-31T10:00:02'),
			facts('d', 'IMG_0004.JPG', '2026-07-31T10:00:03'),
			facts('e', 'X_0004.JPG', '2026-07-31T10:00:03', { model: 'X' }),
		)
		const rendered = renderCopies(copySources(selected('a', 'b', 'c', 'd', 'e'), phones, { motion: true, rejects: false }).sources, naming())

		const plan = planCopies(rendered, [
			{ state: 'new', suffix: null },
			{ state: 'identical', suffix: null },
			{ state: 'conflict', suffix: 2 },
			{ state: 'conflict', suffix: 3 },
			{ state: 'new', suffix: null },
		], (key) => (key === 'd' ? 'skip' : 'suffix'))

		expect(plan.map(({ state, shownName, copies }) => [state, shownName.slice(-7), copies])).toEqual([
			['new', 'ip_0001', true],
			['identical', 'ip_0002', false],
			['conflict', '_0003-2', true],
			['skipped', 'ip_0004', false],
			['same', '_0004-2', true],
		])
		expect(copyCounts(plan)).toEqual({ photos: 3, files: 3, bytes: 3000, conflicts: 2, notCopied: 2, identical: 1 })
	})

	// spec: IMMICH-008.32, IMMICH-008.33
	it('leaves out a picture copied before unless it is copied again, then as its new name says', () => {
		const answers = [{ state: 'new', suffix: null, before: 'Old/a.jpg' }, { state: 'conflict', suffix: 2, before: 'Old/b.RAF' }, { state: 'new', suffix: null }] as const
		const states = (again: string[]) => planCopies(trip(), answers, () => 'suffix', (key) => again.includes(key)).map(({ state, copies, before }) => [state, copies, before])

		expect(states([])).toEqual([['before', false, 'Old/a.jpg'], ['before', false, 'Old/b.RAF'], ['new', true, null]])
		expect(states(trip().slice(0, 2).map(({ source }) => source.key))).toEqual([['new', true, null], ['conflict', true, null], ['new', true, null]])
		expect(copyCounts(planCopies(trip(), answers, () => 'suffix'))).toMatchObject({ photos: 1, notCopied: 2, conflicts: 0 })
	})

	it('takes a picture without an answer yet as new', () => {
		const plan = planCopies(trip(), [], () => 'suffix')

		expect(plan.map(({ state }) => state)).toEqual(['new', 'new', 'new'])
		expect(copyCounts(plan).files).toBe(4)
	})
})

describe('landingFolders', () => {
	// spec: IMMICH-008.3
	it('counts the pictures per target subfolder in the order they appear', () => {
		expect(landingFolders(trip(false))).toEqual([{ folder: '2026/07_Juli/Summer-trip', count: 1 }, { folder: '2026/08_August/Summer-trip', count: 2 }])
	})
})
