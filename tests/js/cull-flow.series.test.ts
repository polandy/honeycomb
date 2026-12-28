// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CullApi } from '../../src/cull/cull-seams.ts'
import type { StoredDecision } from '../../src/logic/decision.ts'
import type { ListingEntry } from '../../src/logic/listing.ts'
import type { SeriesWrite } from '../../src/logic/series-edit.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useCull } from '../../src/cull/cull-flow.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { logger } from '../../src/shared/logger.ts'
import { fakeFlags, fakeStorage, NO_SERIES, NO_SIDECARS, NO_TAGS, SAVED_SERIES, SET, stored } from './app-cull.ts'
import { listingEntry } from './logic/listing-entries.ts'

afterEach(() => vi.restoreAllMocks())

/** A cull opened on the entries over the given endpoints, the rows in the flag table. */
function openedCull(entries: readonly ListingEntry[], api: Partial<CullApi> = {}, rows: StoredDecision[] = [], sidecars = NO_SIDECARS) {
	const flags = fakeFlags(rows)
	const cull = useCull({
		hashImage: () => new Promise(() => undefined),
		saveVisualHashes: async () => undefined,
		measureImage: async () => ({ sharpness: 0, focusTile: 0 }),
		saveQualityValues: async () => undefined,
		wait: async () => {},
		warmPreviews: async () => undefined,
		flags: flags.api,
		lookupSeries: NO_SERIES,
		saveSeries: SAVED_SERIES,
		tags: NO_TAGS,
		...api,
	}, fakeStorage(), () => DEFAULT_SETTINGS, sidecars)
	cull.open(SET, flags.listed(entries))
	return cull
}

/** Four shots a second apart, so the automatic rule makes them one series. */
const BURST = [10, 11, 12, 13].map((time, index) => listingEntry(index + 1, `/Trip/${String.fromCharCode(65 + index)}.JPG`, { captureTime: time }))

const names = (cull: ReturnType<typeof openedCull>) => cull.series.value.map(({ members }) => members.map((picture) => picture.baseName))

describe('useCull: open series', () => {
	// spec: SERIES-003.25
	it('marks the series with a member still without a hash as open', () => {
		const cull = openedCull([
			listingEntry(1, '/Trip/A.JPG', { captureTime: 10, visualHash: { method: 1, hash: '0000000000000000' } }),
			listingEntry(2, '/Trip/B.JPG', { captureTime: 11, visualHash: { method: 1, hash: '0000000000000000' } }),
			listingEntry(3, '/Trip/C.JPG', { captureTime: 500 }),
			listingEntry(4, '/Trip/D.JPG', { captureTime: 501 }),
		])

		expect([...cull.openSeries.value].map((each) => each.baseName)).toEqual(['C', 'D'])
	})
})

describe('useCull: whether the series are settled', () => {
	const HASH = { method: 1, hash: '0000000000000000' }
	const HASHED = [10, 11].map((time, index) => listingEntry(index + 1, `/Trip/${index}.JPG`, { captureTime: time, visualHash: HASH }))

	// spec: LOUPE-001.46
	it('is settled once the stored series answered and no hash is still to come', async () => {
		const cull = openedCull(HASHED)
		await flushPromises()

		expect(cull.seriesSettled.value).toBe(true)
	})

	// spec: LOUPE-001.46
	it('is not settled while the stored series are read', async () => {
		const cull = openedCull(HASHED, { lookupSeries: () => new Promise(() => undefined) })
		await flushPromises()

		expect(cull.seriesSettled.value).toBe(false)
	})

	// spec: LOUPE-001.46
	it('is not settled while a visual hash is still computed', async () => {
		const cull = openedCull(BURST)
		await flushPromises()

		expect(cull.seriesSettled.value).toBe(false)
	})

	// spec: LOUPE-001.46
	it('is not settled while the sidecars are read', async () => {
		const cull = openedCull(HASHED, {}, [], { ...NO_SIDECARS, read: () => new Promise(() => undefined) })
		await flushPromises()

		expect(cull.seriesSettled.value).toBe(false)
	})
})

describe('useCull: stored series', () => {
	// spec: SERIES-005.2
	it('takes stored series and kept-out pictures out before the automatic rule', async () => {
		const cull = openedCull([...BURST, listingEntry(5, '/Trip/E.JPG', { captureTime: 14 })], {
			lookupSeries: async () => ({ series: [{ id: 7, status: 'open', fileIds: [1, 4], elsewhere: true }], keptOut: [2] }),
		})
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D', 'E']])

		await flushPromises()

		expect(names(cull)).toEqual([['A', 'D'], ['C', 'E']])
		expect(cull.series.value[0]!.stored).toEqual({ id: 7, status: 'open', elsewhere: true })
	})

	// spec: SERIES-005.26
	it('logs a failed read, keeps every series automatic and still reads the decisions', async () => {
		const error = new Error('offline')
		const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const cull = openedCull(BURST, { lookupSeries: async () => Promise.reject(error) }, [stored(1, 'picked')])
		await flushPromises()

		expect(logged).toHaveBeenCalledWith('Could not read the stored series; every series shows as automatic', { error })
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
		expect(cull.decisionOf(cull.series.value[0]!.members[0]!).flag).toBe('picked')
	})

	// spec: SERIES-005.25
	it('reads the stored series of files moved back under a new file id', async () => {
		const asked: number[][] = []
		const cull = openedCull(BURST, {
			lookupSeries: async (fileIds) => {
				asked.push([...fileIds])
				return { series: [{ id: 7, status: 'open', fileIds: [...fileIds], elsewhere: false }], keptOut: [] }
			},
		})
		await flushPromises()
		cull.removeFiles(new Set([1]))

		cull.restoreFiles([{ ...BURST[0]!, fileId: 9 }])
		await flushPromises()

		expect(asked).toEqual([[1, 2, 3, 4], [9]])
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
		expect(cull.series.value[0]!.stored?.id).toBe(7)
	})
})

describe('useCull: series edits', () => {
	/** A cull on the burst that records its series writes and answers new series with ids from 31 on. */
	function editedCull(api: Partial<CullApi> = {}, rows: StoredDecision[] = []) {
		const written: SeriesWrite[] = []
		const cull = openedCull(BURST, {
			saveSeries: async (write) => {
				written.push(write)
				return { ids: write.series.map(({ id }, index) => id ?? 31 + index) }
			},
			...api,
		}, rows)
		return { cull, written }
	}

	// spec: SERIES-005.10
	it('removes a picture from an automatic series as one undo step: the rest is stored, the picture kept out', async () => {
		const { cull, written } = editedCull()
		await flushPromises()
		const [series] = cull.series.value

		const step = cull.removeFromSeries(series!, series!.members[1]!)
		await flushPromises()

		expect(step).toMatchObject({ kind: 'series', edit: 'remove', names: ['B'] })
		expect(written).toEqual([{ series: [{ id: null, status: 'open', fileIds: [1, 3, 4] }], keptOut: [2], released: [] }])
		expect(names(cull)).toEqual([['A', 'C', 'D']])
		expect(cull.series.value[0]!.stored).toEqual({ id: 31, status: 'open', elsewhere: false })

		expect(cull.undo()).toBe(step)
		await flushPromises()
		expect(written.at(-1)).toEqual({ series: [], keptOut: [], released: [1, 3, 4, 2] })
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
		expect(cull.series.value[0]!.stored).toBeUndefined()
	})

	// spec: SERIES-005.13
	it('dissolves a stored series as one undo step and brings it back with the same members', async () => {
		const { cull, written } = editedCull({ lookupSeries: async () => ({ series: [{ id: 12, status: 'open', fileIds: [1, 2, 3, 4], elsewhere: false }], keptOut: [] }) })
		await flushPromises()

		const step = cull.dissolveSeries(cull.series.value[0]!)
		await flushPromises()

		expect(step).toMatchObject({ kind: 'series', edit: 'dissolve', names: ['A', 'B', 'C', 'D'] })
		expect(written).toEqual([{ series: [], keptOut: [1, 2, 3, 4], released: [] }])
		expect(names(cull)).toEqual([])

		cull.undo()
		await flushPromises()
		expect(written.at(-1)).toEqual({ series: [{ id: 12, status: 'open', fileIds: [1, 2, 3, 4] }], keptOut: [], released: [] })
		expect(cull.series.value[0]!.stored?.id).toBe(12)

		cull.redo()
		expect(names(cull)).toEqual([])
	})

	// spec: SERIES-005.18
	it('shows the listed members of a series with members in other folders and edits only them', async () => {
		const { cull, written } = editedCull({ lookupSeries: async () => ({ series: [{ id: 12, status: 'open', fileIds: [1, 2, 3], elsewhere: true }], keptOut: [] }) })
		await flushPromises()

		expect(names(cull)).toEqual([['A', 'B', 'C']])
		expect(cull.series.value[0]!.stored).toEqual({ id: 12, status: 'open', elsewhere: true })
		const [A, B, , D] = cull.pictures.value
		cull.removeFromSeries(cull.series.value[0]!, B!)
		cull.editSelection('add', [A!, D!])
		await flushPromises()

		expect(written.flatMap(({ series, keptOut, released }) => [...series.flatMap(({ fileIds }) => fileIds), ...keptOut, ...released]).every((fileId) => fileId <= 4)).toBe(true)
		expect(cull.series.value[0]!.stored?.elsewhere).toBe(true)
	})

	// spec: SERIES-005.4, SERIES-005.5
	it('makes a new series of the selected pictures as one undo step, storing the rest of their series', async () => {
		const { cull, written } = editedCull()
		await flushPromises()
		const [A, B, C, D] = cull.pictures.value

		const step = cull.editSelection('new', [C!, D!])
		await flushPromises()

		expect(step).toMatchObject({ kind: 'series', edit: 'new', names: ['C', 'D'], series: 1 })
		expect(written).toEqual([{ series: [{ id: null, status: 'open', fileIds: [1, 2] }, { id: null, status: 'open', fileIds: [3, 4] }], keptOut: [], released: [] }])
		expect(cull.series.value.map(({ members }) => members)).toEqual([[A, B], [C, D]])

		cull.undo()
		await flushPromises()
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
	})

	// spec: SERIES-005.7
	it('merges the series the selection touches, naming every photo of the merged series', async () => {
		const { cull } = editedCull({ lookupSeries: async () => ({ series: [{ id: 12, status: 'open' as const, fileIds: [1, 2] }, { id: 13, status: 'open' as const, fileIds: [3, 4] }].map((series) => ({ ...series, elsewhere: false })), keptOut: [] }) })
		await flushPromises()
		const [A, , C] = cull.pictures.value

		const step = cull.editSelection('merge', [A!, C!])
		await flushPromises()

		expect(step).toMatchObject({ edit: 'merge', names: ['A', 'B', 'C', 'D'], series: 2 })
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
		expect(cull.series.value[0]!.stored?.id).toBe(12)
	})

	// spec: SERIES-005.8, SERIES-005.9
	it('merges two series under the first one\'s id as one undo step, open unless both were done', async () => {
		const { cull, written } = editedCull({ lookupSeries: async () => ({ series: [{ id: 12, status: 'done' as const, fileIds: [1, 2] }, { id: 13, status: 'open' as const, fileIds: [3, 4] }].map((series) => ({ ...series, elsewhere: false })), keptOut: [] }) })
		await flushPromises()

		const step = cull.mergeSeries(cull.everySeries.value)
		await flushPromises()

		expect(step).toMatchObject({ kind: 'series', edit: 'merge', names: ['A', 'B', 'C', 'D'], series: 2 })
		expect(written).toEqual([{ series: [{ id: 12, status: 'open', fileIds: [1, 2, 3, 4] }], keptOut: [], released: [] }])
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])

		cull.undo()
		await flushPromises()
		expect(written.at(-1)).toEqual({ series: [{ id: 12, status: 'done', fileIds: [1, 2] }, { id: 13, status: 'open', fileIds: [3, 4] }], keptOut: [], released: [] })
	})

	// spec: SERIES-005.14
	it('marks an automatic series done as one undo step: its unflagged pictures count as decided but keep their flag', async () => {
		const { cull, written } = editedCull({}, [stored(3, 'picked')])
		await flushPromises()
		const [A, , C] = cull.pictures.value

		const step = cull.markSeries(cull.series.value[0]!, 'done')
		await flushPromises()

		expect(step).toMatchObject({ kind: 'series', edit: 'done', names: ['A', 'B', 'C', 'D'], series: 1 })
		expect(written).toEqual([{ series: [{ id: null, status: 'done', fileIds: [1, 2, 3, 4] }], keptOut: [], released: [] }])
		expect(cull.progress.value).toEqual({ decided: 4, total: 4 })
		expect([cull.decidedOf(A!), cull.decisionOf(A!).flag, cull.decisionOf(C!).flag]).toEqual([true, 'unflagged', 'picked'])
		expect(cull.series.value).toEqual([])
		expect(cull.everySeries.value[0]!.stored).toEqual({ id: 31, status: 'done', elsewhere: false })

		cull.undo()
		await flushPromises()
		expect(written.at(-1)).toEqual({ series: [], keptOut: [], released: [1, 2, 3, 4] })
		expect(cull.progress.value).toEqual({ decided: 1, total: 4 })
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
	})

	// spec: SERIES-005.15
	it('reopens a done series as one undo step', async () => {
		const { cull, written } = editedCull({ lookupSeries: async () => ({ series: [{ id: 12, status: 'done', fileIds: [1, 2, 3, 4], elsewhere: false }], keptOut: [] }) })
		await flushPromises()
		expect(cull.progress.value).toEqual({ decided: 4, total: 4 })

		const step = cull.markSeries(cull.everySeries.value[0]!, 'open')
		await flushPromises()

		expect(step).toMatchObject({ kind: 'series', edit: 'reopen', names: ['A', 'B', 'C', 'D'] })
		expect(written).toEqual([{ series: [{ id: 12, status: 'open', fileIds: [1, 2, 3, 4] }], keptOut: [], released: [] }])
		expect(cull.progress.value).toEqual({ decided: 0, total: 4 })
		expect(names(cull)).toEqual([['A', 'B', 'C', 'D']])
	})

	// spec: SERIES-005.28
	it('marks the series of the selection done and reopens it, as the compare does', async () => {
		const { cull } = editedCull()
		await flushPromises()
		const [A] = cull.pictures.value

		const marked = cull.editSelection('done', [A!])
		await flushPromises()
		expect(marked).toMatchObject({ edit: 'done', names: ['A', 'B', 'C', 'D'], series: 1 })
		expect(cull.progress.value).toEqual({ decided: 4, total: 4 })

		const reopened = cull.editSelection('done', [A!])
		await flushPromises()
		expect(reopened).toMatchObject({ edit: 'reopen', names: ['A', 'B', 'C', 'D'] })
		expect(cull.progress.value).toEqual({ decided: 0, total: 4 })
	})
})
