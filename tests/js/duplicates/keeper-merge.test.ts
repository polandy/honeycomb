// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FlagItem } from '../../../src/cull/flags-api.ts'
import type { KeeperMergeApi } from '../../../src/duplicates/keeper-merge.ts'
import type { DuplicateCopy } from '../../../src/logic/duplicates.ts'
import type { SidecarSaveAnswer, SidecarSaveItem } from '../../../src/logic/sidecar-sync.ts'

import { describe, expect, it } from 'vitest'
import { keeperPicture, MergeFailedError, readGroups, writeKeeperMerge } from '../../../src/duplicates/keeper-merge.ts'
import { keeperMerge } from '../../../src/logic/duplicates-merge.ts'
import { sidecarDecision } from '../../../src/logic/xmp/decision.ts'
import { writeSidecar } from '../../../src/logic/xmp/merge.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { sidecarTags } from '../../../src/logic/xmp/tags.ts'
import { copy, file, group, xmpOf, xmpReads } from '../duplicates-fixtures.ts'

const TIME = { epochMs: 1_700_000_000_000, offsetMinutes: 0 }
const EXISTING = writeSidecar(null, { rating: 2 }, false, TIME)

/** A keeper JPEG `IMG_1.jpg` (id 11) with its sidecar `IMG_1.jpg.xmp` (id 12), or without one. */
function keeper(withSidecar = true, over: Partial<DuplicateCopy> = {}): DuplicateCopy {
	const files = [{ fileId: 11, name: 'IMG_1.jpg', size: 10, etag: 'e11', role: 'rendered' as const }]
	return {
		lead: 11,
		folder: 'Photos/2024',
		files: withSidecar ? [...files, { fileId: 12, name: 'IMG_1.jpg.xmp', size: EXISTING.length, etag: 'e12', role: 'sidecar' as const }] : files,
		width: 1,
		height: 1,
		captureTime: null,
		camera: null,
		export: false,
		flag: null,
		keepRaw: false,
		rating: 2,
		colourLabel: null,
		tags: [],
		locked: false,
		kept: null,
		...over,
	}
}

/** A fake server that records what was saved and answers `saveResult` and `skipped`. */
function fakeApi(saveResult: SidecarSaveAnswer['result'] = 'saved', skipped: FlagItem[] = [], lookup: 'read' | 'locked' = 'read') {
	const saved: SidecarSaveItem[] = []
	const flags: FlagItem[] = []
	const api: KeeperMergeApi = {
		lookupSidecars: async (ids) => ids.map(() => (lookup === 'read' ? { result: 'read' as const, bytes: EXISTING, etag: 'e12', size: EXISTING.length, mtime: 1 } : { result: 'locked' as const })),
		lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })),
		saveSidecars: async (items) => {
			saved.push(...items)
			return items.map(() => (saveResult === 'saved' ? { result: 'saved' as const, fileId: 12, etag: 'e13', size: 1, mtime: 2 } : { result: saveResult }))
		},
		saveFlags: async (items) => {
			flags.push(...items)
			return { saved: items.map((item) => item.fileId), skipped: skipped.map((item) => ({ fileId: item.fileId, reason: 'notPermitted' })) }
		},
		now: () => TIME,
	}
	return { api, saved, flags }
}

describe('writeKeeperMerge', () => {
	// spec: DUPLICATES-006.2
	it('writes the rating and the tags into the keeper sidecar, changing it in place', async () => {
		const { api, saved, flags } = fakeApi()

		await writeKeeperMerge(api, keeper(), { decision: { rating: 4 }, tags: ['People/Ann'] }, true)

		expect(saved).toHaveLength(1)
		const item = saved[0]!
		expect('fileId' in item && item.fileId).toBe(12)
		const packet = readXmp(item.bytes)
		expect(sidecarDecision(packet, false).rating).toBe(4)
		expect(sidecarTags(packet)).toEqual(['People/Ann'])
		expect(flags).toEqual([])
	})

	// spec: DUPLICATES-006.2
	it('creates the keeper sidecar beside the photo when it has none', async () => {
		const { api, saved } = fakeApi()

		await writeKeeperMerge(api, keeper(false), { decision: { rating: 5 }, tags: [] }, true)

		expect(saved.map((item) => ('path' in item ? item.path : null))).toEqual(['/Photos/2024/IMG_1.jpg.xmp'])
	})

	// spec: DUPLICATES-006.2
	it('saves the merged flag and Keep RAW for every photo file of the keeper', async () => {
		const { api, flags } = fakeApi()
		const pair = keeper(false, { files: [{ fileId: 10, name: 'IMG_1.cr3', size: 1, etag: 'e10', role: 'raw' }, { fileId: 11, name: 'IMG_1.jpg', size: 1, etag: 'e11', role: 'rendered' }], flag: 'picked' })

		await writeKeeperMerge(api, pair, { decision: { keepRaw: true }, tags: [] }, false)

		expect(flags).toEqual([{ fileId: 10, flag: 'picked', keepRaw: true }, { fileId: 11, flag: 'picked', keepRaw: true }])
	})

	// spec: DUPLICATES-006.2
	it('keeps flag and Keep RAW out of the sidecar while they are not written to XMP', async () => {
		const { api, saved, flags } = fakeApi()

		await writeKeeperMerge(api, keeper(), { decision: { flag: 'rejected' }, tags: [] }, false)

		expect(saved).toEqual([])
		expect(flags).toEqual([{ fileId: 11, flag: 'rejected', keepRaw: false }])
	})

	// spec: DUPLICATES-006.2
	it('writes nothing for an empty merge', async () => {
		const { api, saved, flags } = fakeApi()

		await writeKeeperMerge(api, keeper(), { decision: {}, tags: [] }, true)

		expect([saved, flags]).toEqual([[], []])
	})

	// spec: DUPLICATES-006.3
	it('fails when the sidecar cannot be read, before any write', async () => {
		const { api, saved, flags } = fakeApi('saved', [], 'locked')

		await expect(writeKeeperMerge(api, keeper(), { decision: { flag: 'picked', rating: 4 }, tags: [] }, true)).rejects.toThrow(new MergeFailedError('The sidecar /Photos/2024/IMG_1.jpg.xmp could not be read: locked'))
		expect([saved, flags]).toEqual([[], []])
	})

	// spec: DUPLICATES-006.3
	it('fails when the sidecar save is refused, and saves no flag after it', async () => {
		const { api, flags } = fakeApi('changed')

		await expect(writeKeeperMerge(api, keeper(), { decision: { flag: 'picked', rating: 4 }, tags: [] }, true)).rejects.toThrow(new MergeFailedError('A sidecar of IMG_1 was not saved: changed'))
		expect(flags).toEqual([])
	})

	// spec: DUPLICATES-006.3
	it('fails when a flag row is skipped', async () => {
		const { api } = fakeApi('saved', [{ fileId: 11, flag: 'picked', keepRaw: false }])

		await expect(writeKeeperMerge(api, keeper(false), { decision: { flag: 'picked' }, tags: [] }, false)).rejects.toThrow(new MergeFailedError('The flag of 11 was not saved: notPermitted'))
	})
})

/** The keeper A (JPEG 1, sidecar 2) and the copy B (JPEG 3, sidecar 4) of one photo, the listing's facts `a` and `b`. */
function twoCopies(a: Partial<DuplicateCopy> = {}, b: Partial<DuplicateCopy> = {}) {
	const files = (jpeg: number) => [{ ...file('IMG_1.jpg'), fileId: jpeg }, { ...file('IMG_1.jpg.xmp', 'sidecar'), fileId: jpeg + 1 }]
	return group('g', { copies: [{ ...copy(1, ...files(1)), folder: 'A', rating: null, ...a }, { ...copy(3, ...files(3)), folder: 'B', rating: null, ...b }] })
}

describe('readGroups', () => {
	/** The merge into the first copy of what the files hold. */
	async function mergeOf(listed: ReturnType<typeof twoCopies>, xmp: Record<number, Uint8Array>) {
		const [read] = await readGroups({ ...fakeApi().api, ...xmpReads(xmp) }, [listed])
		return keeperMerge(read!, 0)
	}

	// spec: DUPLICATES-006.23
	it('keeps the 5 stars and red of a keeper the listing knows no rating of', async () => {
		const merge = await mergeOf(twoCopies({}, { rating: 3, colourLabel: 'blue' }), { 2: xmpOf({ rating: 5, colourLabel: 'red' }), 4: xmpOf({ rating: 3, colourLabel: 'blue' }) })

		expect(merge).toEqual({ decision: {}, tags: [] })
	})

	// spec: DUPLICATES-006.23
	it('brings the 5 stars, the label and the tags of a copy the listing knows nothing of to the keeper', async () => {
		const merge = await mergeOf(twoCopies({ rating: 3 }), { 2: xmpOf({ rating: 3 }), 4: xmpOf({ rating: 5, colourLabel: 'red' }, ['Trips/2024']) })

		expect(merge).toEqual({ decision: { rating: 5, colourLabel: 'red' }, tags: ['Trips/2024'] })
	})

	// spec: DUPLICATES-006.23
	it('reads the embedded XMP of a JPEG without its own sidecar, and not of one that has it', async () => {
		const listed = twoCopies()
		const bare = { ...listed, copies: [listed.copies[0]!, { ...listed.copies[1]!, files: listed.copies[1]!.files.slice(0, 1) }] }

		expect(await mergeOf(bare, { 1: xmpOf({ rating: 5 }), 2: xmpOf({ rating: 1 }), 3: xmpOf({ rating: 4 }, ['A']) })).toEqual({ decision: { rating: 4 }, tags: ['A'] })
	})

	// spec: DUPLICATES-006.23
	it('drops a rating the listing knew that the files no longer hold', async () => {
		const merge = await mergeOf(twoCopies({}, { rating: 5, colourLabel: 'red', tags: ['Old'] }), { 2: xmpOf({}), 4: xmpOf({ rating: 1 }) })

		expect(merge).toEqual({ decision: { rating: 1 }, tags: [] })
	})

	// spec: DUPLICATES-006.23
	it('takes the highest rating of a copy with several sidecars', async () => {
		const listed = twoCopies()
		const pair = { ...listed.copies[0]!, files: [...listed.copies[0]!.files, { ...file('IMG_1.cr3', 'raw'), fileId: 5 }, { ...file('IMG_1.cr3.xmp', 'sidecar'), fileId: 6 }] }

		expect(await mergeOf({ ...listed, copies: [pair, listed.copies[1]!] }, { 2: xmpOf({ rating: 2 }), 6: xmpOf({ rating: 5 }), 4: xmpOf({ rating: 4 }) })).toEqual({ decision: {}, tags: [] })
	})

	// spec: DUPLICATES-006.23
	it('adds the pick and Keep RAW of the files to those of the decision store', async () => {
		const [read] = await readGroups({ ...fakeApi().api, ...xmpReads({ 2: xmpOf({}), 4: xmpOf({ flag: 'picked', keepRaw: true }) }) }, [twoCopies({ flag: 'rejected', keepRaw: true })])

		expect(read!.copies.map(({ flag, keepRaw }) => [flag, keepRaw])).toEqual([['rejected', true], ['picked', true]])
	})

	// spec: DUPLICATES-006.24
	it('answers null for a group with an unreadable, vanished or damaged sidecar, and reads the others', async () => {
		const other = (id: string, from: number) => ({ ...twoCopies(), id, copies: twoCopies().copies.map((each) => ({ ...each, files: each.files.map((one) => ({ ...one, fileId: one.fileId + from })) })) })
		const api = { ...fakeApi().api, ...xmpReads({ 2: xmpOf({}), 4: new TextEncoder().encode('no xmp'), 12: xmpOf({}), 22: xmpOf({}), 32: xmpOf({}), 34: xmpOf({}) }, [14]) }

		const read = await readGroups(api, [other('damaged', 0), other('locked', 10), other('vanished', 20), other('fine', 30)])

		expect(read.map((each) => each?.id ?? null)).toEqual([null, null, null, 'fine'])
	})

	// spec: DUPLICATES-006.24
	it('answers null for a group whose embedded XMP cannot be read', async () => {
		const listed = group('g', { copies: [copy(1, { ...file('a.jpg'), fileId: 1 }), copy(2, { ...file('b.jpg'), fileId: 2 })] })

		expect(await readGroups({ ...fakeApi().api, ...xmpReads({}, [2]) }, [listed])).toEqual([null])
	})

	it('asks the server nothing for copies that hold no metadata file', async () => {
		const raws = group('g', { copies: [copy(1, { ...file('a.cr3', 'raw'), fileId: 1 }), copy(2, { ...file('b.cr3', 'raw'), fileId: 2 })] })
		const refuse = async () => Promise.reject(new Error('asked'))

		const [read] = await readGroups({ lookupSidecars: refuse, lookupEmbeddedXmp: refuse }, [raws])

		expect(read!.copies.map(({ rating, tags }) => [rating, tags])).toEqual([[null, []], [null, []]])
	})
})

describe('keeperPicture', () => {
	it('makes a RAW-only copy a single of its RAW', () => {
		const picture = keeperPicture(keeper(false, { files: [{ fileId: 10, name: 'IMG_1.cr3', size: 1, etag: 'e10', role: 'raw' }] }))

		expect([picture.raw?.path, picture.rendered, picture.baseName]).toEqual(['/Photos/2024/IMG_1.cr3', null, 'IMG_1'])
	})

	it('refuses a copy without a photo file', () => {
		expect(() => keeperPicture(keeper(false, { files: [] }))).toThrow(MergeFailedError)
	})
})
