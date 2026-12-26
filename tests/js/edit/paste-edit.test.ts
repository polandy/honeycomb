// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditClip } from '../../../src/edit/edit-clipboard.ts'
import type { EditSettings } from '../../../src/logic/edit/schema.ts'
import type { ListingEntry, SourceEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clipOf } from '../../../src/edit/edit-clipboard.ts'
import { pastedState, pasteEdit } from '../../../src/edit/paste-edit.ts'
import { logger } from '../../../src/shared/logger.ts'
import { exposed, failureOf, fakeEditContext, NO_CHANGE, pairOf, photo, sidecarStore, SIZE, writeOf } from './edit-fakes.ts'

const RENDERED = { kind: 'rendered' } as const
const ONLY_EXPOSURE = new Set(['exposure'])
const clip = (settings: EditSettings, checked: Iterable<string> = ONLY_EXPOSURE, orientation = 1): EditClip => clipOf(writeOf(settings, orientation), 'IMG_9', new Set(checked))
const names = (pictures: readonly { readonly picture: { readonly baseName: string } }[]) => pictures.map(({ picture }) => picture.baseName)
const every = () => true

beforeEach(() => {
	vi.restoreAllMocks()
	vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
	vi.spyOn(logger, 'error').mockImplementation(() => undefined)
})

describe('pastedState', () => {
	const CROP = { cx: 10, cy: 20, w: 300, h: 200, angle: 0 }

	// spec: EDIT-006.8
	it('takes the checked settings, a neutral one too, and keeps every other', () => {
		const target = { settings: { values: { exposure: 2, contrast: 30, saturation: 12 }, grayscale: false, crop: CROP }, orientation: 1 }
		const pasted = pastedState(target, SIZE, RENDERED, clip({ ...NO_CHANGE, values: { exposure: 0.5 } }, ['exposure', 'contrast']))

		expect(pasted).toEqual({ settings: { values: { exposure: 0.5, contrast: 0, saturation: 12 }, grayscale: false, crop: CROP }, orientation: 1 })
	})

	// spec: EDIT-006.9
	it.each([
		['Rotate', ['rotate'], 1, 7, 6],
		['Rotate on a mirrored photo, which stays mirrored', ['rotate'], 2, 6, 7],
		['Flip', ['flip'], 6, 2, 7],
		['Flip of a photo that is not mirrored', ['flip'], 7, 1, 6],
		['both', ['rotate', 'flip'], 3, 5, 5],
		['neither', ['exposure'], 3, 5, 3],
	])('applies %s as it is on the source', (_what, checked, target, source, expected) => {
		expect(pastedState({ settings: NO_CHANGE, orientation: target }, SIZE, RENDERED, clip(exposed(1), checked, source)).orientation).toBe(expected)
	})

	// spec: EDIT-006.9
	it('turns the crop the target keeps along with the photo', () => {
		const pasted = pastedState({ settings: { ...NO_CHANGE, crop: CROP }, orientation: 1 }, SIZE, RENDERED, clip(NO_CHANGE, ['rotate'], 6))

		expect(pasted.orientation).toBe(6)
		expect(pasted.settings.crop).toMatchObject({ cx: -20, cy: 10, w: 200, h: 300 })
	})

	// spec: EDIT-006.9
	it('fits a copied crop as a share of the turned target', () => {
		const pasted = pastedState({ settings: NO_CHANGE, orientation: 6 }, SIZE, RENDERED, clip({ ...NO_CHANGE, crop: { cx: 0, cy: 0, w: 300, h: 200, angle: 0 } }, ['crop']))

		expect(pasted.settings.crop).toMatchObject({ cx: 0, cy: 0, w: 200, h: 300 })
	})
})

describe('pasteEdit', () => {
	// spec: EDIT-006.12
	it('writes in the order given, one picture at a time, and tells what to undo', async () => {
		const running: string[] = []
		const { context, calls } = fakeEditContext({ stored: new Map([[2, { ...NO_CHANGE, values: { saturation: 5 } }]]), write: async ([change]) => {
			running.push(`start ${change!.picture.baseName}`)
			await Promise.resolve()
			running.push(`end ${change!.picture.baseName}`)
			return []
		} })
		const pictures = [photo(3), photo(2)]

		const result = await pasteEdit(pictures, clip(exposed(1)), { context, mayWrite: every })

		expect(running).toEqual(['start IMG_3', 'end IMG_3', 'start IMG_2', 'end IMG_2'])
		expect(calls.writes[1]).toEqual([{ name: 'IMG_2', settings: { values: { saturation: 5, exposure: 1 }, grayscale: false, crop: null } }])
		expect(result).toMatchObject({ skipped: [], failed: [], stopped: false })
		expect(result.written.map(({ before, after }) => [before.settings, after.settings?.values.exposure])).toEqual([[null, 1], [{ ...NO_CHANGE, values: { saturation: 5 } }, 1]])
		expect(context.edits.editOf(pictures[0]!)?.settings?.values.exposure).toBe(1)
	})

	// spec: EDIT-006.12
	it('skips a read-only photo, a video and an Immich asset, each with its reason, and reads none of them', async () => {
		const { context, calls } = fakeEditContext()
		const video = photo(2, { mime: 'video/mp4' })
		const { etag: _etag, ...asset } = photo(4).rendered!
		const immich: Picture<SourceEntry> = { ...photo(4), rendered: asset, sidecars: [] }
		const locked = photo(1)

		const result = await pasteEdit([locked, video, immich, photo(3)], clip(exposed(1)), { context, mayWrite: (picture) => picture !== locked })

		expect(result.skipped.map(({ picture, reason }) => [picture.baseName, reason])).toEqual([['IMG_1', 'readOnly'], ['IMG_2', 'video'], ['IMG_4', 'noSidecar']])
		expect(names(result.written)).toEqual(['IMG_3'])
		expect(calls.reads).toEqual(['IMG_3'])
	})

	// spec: EDIT-006.12
	it('goes on after a photo that failed to save, to read or to load, and shows that photo as before', async () => {
		const { context } = fakeEditContext({
			read: async (picture) => {
				if (picture.baseName === 'IMG_2') {
					return { failed: 'malformed' }
				}
				if (picture.baseName === 'IMG_3') {
					throw new Error('no size')
				}
				return { edit: writeOf(null) }
			},
			write: async ([change]) => (change!.picture.baseName === 'IMG_1' ? [failureOf(change!.picture, 'locked')] : []),
		})
		const pictures = [photo(1), photo(2), photo(3), photo(4)]

		const result = await pasteEdit(pictures, clip(exposed(1)), { context, mayWrite: every })

		expect(result.failed.map(({ picture, reason, path }) => [picture.baseName, reason, path])).toEqual([['IMG_1', 'locked', '/P/IMG_1.JPG.xmp'], ['IMG_2', 'malformed', '/P/IMG_2.JPG.xmp'], ['IMG_3', 'failed', '/P/IMG_3.JPG.xmp']])
		expect(names(result.written)).toEqual(['IMG_4'])
		expect(context.edits.editOf(pictures[0]!)).toBeNull()
	})

	it('says a read that broke off without a connection did not reach the server', async () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
		const { context } = fakeEditContext({ read: async () => {
			throw new Error('offline')
		} })

		expect((await pasteEdit([photo(1)], clip(exposed(1)), { context, mayWrite: every })).failed.map(({ reason }) => reason)).toEqual(['unreachable'])
	})

	// spec: EDIT-006.12
	it('stops after the picture in flight, whose answer still counts', async () => {
		let isStopped = false
		const { context, calls } = fakeEditContext({ write: async () => {
			isStopped = true
			return []
		} })

		const result = await pasteEdit([photo(1), photo(2)], clip(exposed(1)), { context, mayWrite: every, isStopped: () => isStopped })

		expect(result.stopped).toBe(true)
		expect(names(result.written)).toEqual(['IMG_1'])
		expect(calls.writes).toHaveLength(1)
	})

	// spec: EDIT-006.9
	it('writes a turn with the edit in the same change, and none where the photo does not turn', async () => {
		const { context, calls } = fakeEditContext()
		await pasteEdit([photo(1)], clip(exposed(1), ['exposure', 'rotate'], 6), { context, mayWrite: every })
		await pasteEdit([photo(1)], clip(exposed(1), ['exposure', 'rotate'], 1), { context, mayWrite: every })

		expect(calls.writes.map(([change]) => change!.orientation)).toEqual([6, undefined])
	})

	it('writes a reset where nothing is left of the edit', async () => {
		const { context, calls } = fakeEditContext({ stored: new Map([[1, exposed(1)]]) })
		await pasteEdit([photo(1) as Picture<ListingEntry>], clip(NO_CHANGE), { context, mayWrite: every })

		expect(calls.writes).toEqual([[{ name: 'IMG_1', settings: null }]])
	})

	// spec: EDIT-006.12
	it('tells a pair with one sidecar written from one with none, and tries again from the edit before the paste', async () => {
		const pair = pairOf(1)
		const store = sidecarStore(new Map(pair.sidecars.map(({ path }) => [path, writeOf(exposed(0.2))])))
		const { context } = fakeEditContext(store)
		store.failing.add(pair.sidecars[1]!.path)
		const first = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every })
		expect(store.exposures(pair)).toEqual([1, 0.2])
		expect(first.written).toEqual([])
		expect(first.tried.map(({ reached, before }) => [reached, before.settings])).toEqual([[true, exposed(0.2)]])

		// Failing again keeps the very same change, so no second step is made of it.
		const second = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried: first.tried })
		expect(second.tried[0]).toBe(first.tried[0])
		store.failing.clear()
		const third = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried: second.tried })

		expect(store.exposures(pair)).toEqual([1, 1])
		expect(third.written.map(({ before, after }) => [before.settings, after.settings])).toEqual([[exposed(0.2), exposed(1)]])
		expect(third.tried).toEqual([])
	})

	// spec: EDIT-004.13
	it('gives the step what every try did to the sidecars, and only its own try after an edit in between', async () => {
		const pair = pairOf(1)
		const store = sidecarStore()
		const { context } = fakeEditContext({ ...store, traces: (write) => new Map([[pair, [{ path: `try ${write}`, before: null, after: new Uint8Array() }]]]) })
		const tracesOf = (changes: readonly { readonly traces?: readonly { readonly path: string }[] }[]) => changes.map(({ traces }) => traces?.map(({ path }) => path))
		store.failing.add(pair.sidecars[1]!.path)
		const first = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every })
		expect(tracesOf(first.tried)).toEqual([['try 1']])
		const second = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried: first.tried })
		expect(tracesOf(second.tried)).toEqual([['try 1', 'try 2']])
		store.failing.clear()

		const third = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried: second.tried })
		expect(tracesOf(third.written)).toEqual([['try 1', 'try 2', 'try 3']])
		await store.write([{ picture: pair, edit: writeOf(exposed(3)) }])
		const after = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried: second.tried })
		expect(tracesOf(after.written)).toEqual([['try 4']])
	})

	it('tries again from an edit made since the failed try', async () => {
		const pair = pairOf(1)
		const store = sidecarStore()
		const { context } = fakeEditContext(store)
		store.failing.add(pair.sidecars[1]!.path)
		const { tried } = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every })
		store.failing.clear()
		await store.write([{ picture: pair, edit: writeOf(exposed(3)) }])

		const { written } = await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried })

		expect(written.map(({ before }) => before.settings)).toEqual([exposed(3)])
	})

	it('keeps an earlier try when the photo cannot be read, and none was reached where every sidecar failed', async () => {
		const pair = pairOf(1)
		const store = sidecarStore()
		pair.sidecars.forEach(({ path }) => store.failing.add(path))
		const { tried } = await pasteEdit([pair], clip(exposed(1)), { context: fakeEditContext(store).context, mayWrite: every })
		expect(tried.map(({ reached }) => reached)).toEqual([false])

		const { context } = fakeEditContext({ read: async () => ({ failed: 'unreachable' }) })
		expect((await pasteEdit([pair], clip(exposed(1)), { context, mayWrite: every, tried })).tried).toEqual(tried)
	})
})
