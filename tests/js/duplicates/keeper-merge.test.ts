// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagItem } from '../../../src/cull/flags-api.ts'
import type { KeeperMergeApi } from '../../../src/duplicates/keeper-merge.ts'
import type { DuplicateCopy } from '../../../src/logic/duplicates.ts'
import type { SidecarSaveAnswer, SidecarSaveItem } from '../../../src/logic/sidecar-sync.ts'

import { describe, expect, it } from 'vitest'
import { keeperPicture, MergeFailedError, writeKeeperMerge } from '../../../src/duplicates/keeper-merge.ts'
import { sidecarDecision } from '../../../src/logic/xmp/decision.ts'
import { writeSidecar } from '../../../src/logic/xmp/merge.ts'
import { readXmp } from '../../../src/logic/xmp/parse.ts'
import { sidecarTags } from '../../../src/logic/xmp/tags.ts'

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

describe('keeperPicture', () => {
	it('makes a RAW-only copy a single of its RAW', () => {
		const picture = keeperPicture(keeper(false, { files: [{ fileId: 10, name: 'IMG_1.cr3', size: 1, etag: 'e10', role: 'raw' }] }))

		expect([picture.raw?.path, picture.rendered, picture.baseName]).toEqual(['/Photos/2024/IMG_1.cr3', null, 'IMG_1'])
	})

	it('refuses a copy without a photo file', () => {
		expect(() => keeperPicture(keeper(false, { files: [] }))).toThrow(MergeFailedError)
	})
})
