// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PlannedSave } from '../../../src/logic/sidecar-sync.ts'

import { describe, expect, it } from 'vitest'
import { NO_OWN_SAVES, recordSaves, withOwnSaves } from '../../../src/logic/own-saves.ts'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../../src/logic/pairing.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'

const BYTES = new Uint8Array([1])
const NEF = listingEntry(1, '/P/IMG_0001.NEF')
const JPG = listingEntry(2, '/P/IMG_0001.JPG')
const NEF_XMP = listingEntry(11, '/P/IMG_0001.NEF.xmp', { etag: 'listed', size: 5, mtime: 100 })
const PAIR = pictureOf(NEF, JPG, NEF_XMP)

/** A save of the listed NEF sidecar from `etag`. */
const existing = (etag: string): PlannedSave => ({ picture: PAIR, path: NEF_XMP.path, before: null, item: { fileId: NEF_XMP.fileId, etag, size: 5, bytes: BYTES } })
/** A save that creates the JPEG's sidecar. */
const created: PlannedSave = { picture: PAIR, path: '/P/IMG_0001.JPG.xmp', before: null, item: { path: '/P/IMG_0001.JPG.xmp', bytes: BYTES } }
const saved = (fileId: number, etag: string) => ({ result: 'saved' as const, fileId, etag, size: 9, mtime: 200 })

describe('withOwnSaves', () => {
	// spec: DELETE-002.17
	it('gives a listed sidecar the state of honeycomb\'s last save, following one save after another', () => {
		const once = recordSaves(NO_OWN_SAVES, [existing('listed')], [saved(11, 'first')])
		const twice = recordSaves(once, [existing('first')], [saved(11, 'second')])

		expect(withOwnSaves(PAIR, twice).sidecars).toEqual([{ ...NEF_XMP, etag: 'second', size: 9, mtime: 200 }])
	})

	// spec: DELETE-002.17
	it('adds a sidecar honeycomb created for a member, with the state of its last save', () => {
		const made = recordSaves(NO_OWN_SAVES, [created], [saved(21, 'made')])
		const again = recordSaves(made, [{ ...created, item: { fileId: 21, etag: 'made', size: 9, bytes: BYTES } }], [saved(21, 'again')])

		const sidecars = withOwnSaves(PAIR, again).sidecars
		expect(sidecars.map(({ fileId, path, etag }) => ({ fileId, path, etag }))).toEqual([
			{ fileId: 11, path: NEF_XMP.path, etag: 'listed' },
			{ fileId: 21, path: '/P/IMG_0001.JPG.xmp', etag: 'again' },
		])
	})

	// spec: DELETE-002.17
	it('adds a sidecar honeycomb merged into where it would have created one', () => {
		const path = '/P/IMG_0001.JPG.xmp'
		const merged = recordSaves(NO_OWN_SAVES, [{ ...created, item: { fileId: 30, etag: 'theirs', size: 9, bytes: BYTES } }], [saved(30, 'merged')])

		expect(withOwnSaves(PAIR, merged).sidecars.map(({ fileId, path, etag }) => ({ fileId, path, etag }))).toEqual([
			{ fileId: 11, path: NEF_XMP.path, etag: 'listed' },
			{ fileId: 30, path, etag: 'merged' },
		])
	})

	// spec: DELETE-002.17
	it('adds the one shared sidecar honeycomb created for a pair, with the state of its last save', () => {
		const pair = { ...pictureOf(NEF, JPG), sharedSidecars: true }
		const path = '/P/IMG_0001.xmp'
		const made = recordSaves(NO_OWN_SAVES, [{ picture: pair, path, before: null, item: { path, bytes: BYTES } }], [saved(31, 'made')])
		const again = recordSaves(made, [{ picture: pair, path, before: null, item: { fileId: 31, etag: 'made', size: 9, bytes: BYTES } }], [saved(31, 'again')])

		expect(withOwnSaves(pair, again).sidecars.map(({ fileId, path, etag }) => ({ fileId, path, etag }))).toEqual([{ fileId: 31, path, etag: 'again' }])
		// Either member that stays keeps it; new files at both paths get none (DELETE-002.51).
		for (const left of [NEF, JPG]) {
			expect(withOwnSaves(pictureOf(left), again).sidecars.map(({ fileId }) => fileId)).toEqual([31])
		}
		const successor = pictureOf(listingEntry(4, NEF.path), listingEntry(5, JPG.path))
		expect(withOwnSaves(successor, again)).toEqual(successor)
	})

	// spec: DELETE-002.17
	it('keeps the shared sidecar with either file left when RAW and JPEG are in their own subfolders', () => {
		const settings = { ...DEFAULT_PAIRING_SETTINGS, folderMode: { kind: 'separate-subfolders', rawSubfolder: 'RAW', renderedSubfolder: 'JPG' } as const }
		const paired = (...entries: ReturnType<typeof listingEntry>[]) => ({ ...pairPictures(entries, settings)[0]!, sharedSidecars: true })
		const raw = listingEntry(1, '/P/RAW/IMG_0001.NEF')
		const jpeg = listingEntry(2, '/P/JPG/IMG_0001.JPG')
		const path = '/P/RAW/IMG_0001.xmp'
		const own = recordSaves(NO_OWN_SAVES, [{ picture: paired(raw, jpeg), path, before: null, item: { path, bytes: BYTES } }], [saved(31, 'made')])

		for (const left of [paired(raw, jpeg), paired(raw), paired(jpeg)]) {
			expect(withOwnSaves(left, own).sidecars.map((entry) => [entry.fileId, entry.path])).toEqual([[31, path]])
		}
		const successor = paired(listingEntry(4, raw.path), listingEntry(5, jpeg.path))
		expect(withOwnSaves(successor, own)).toEqual(successor)
	})

	// spec: DELETE-002.18
	it('keeps the listed state of a sidecar another program changed before honeycomb saved it', () => {
		const own = recordSaves(NO_OWN_SAVES, [existing('foreign')], [saved(11, 'mine')])

		expect(withOwnSaves(PAIR, own).sidecars).toEqual([NEF_XMP])
	})

	// spec: DELETE-002.51
	it('gives a new file at a reused path none of the sidecars created for the earlier one', () => {
		const own = recordSaves(NO_OWN_SAVES, [created], [saved(21, 'made')])
		const successor = pictureOf(listingEntry(4, '/P/IMG_0001.JPG'))

		expect(withOwnSaves(successor, own)).toEqual(successor)
		expect(withOwnSaves(PAIR, own).sidecars.map(({ fileId }) => fileId)).toEqual([11, 21])
	})

	// spec: DELETE-002.51
	it('gives a renamed file none of the sidecar created at its earlier path', () => {
		const own = recordSaves(NO_OWN_SAVES, [created], [saved(21, 'made')])
		const renamed = pictureOf(listingEntry(2, '/P/IMG_0009.JPG'))

		expect(withOwnSaves(renamed, own)).toEqual(renamed)
	})

	it('records nothing for a failed save or a failed request', () => {
		const failed = recordSaves(NO_OWN_SAVES, [existing('listed'), created], [{ result: 'changed' }, { result: 'locked' }])
		const unreachable = recordSaves(NO_OWN_SAVES, [existing('listed')], null)

		expect(withOwnSaves(PAIR, failed)).toEqual(PAIR)
		expect(withOwnSaves(PAIR, unreachable)).toEqual(PAIR)
	})

	it('leaves a created sidecar already in the listing and one of another picture out', () => {
		const other = pictureOf(listingEntry(3, '/P/IMG_0002.JPG'))
		const own = recordSaves(NO_OWN_SAVES, [{ ...created, path: NEF_XMP.path, before: null, item: { path: NEF_XMP.path, bytes: BYTES } }], [saved(11, 'mine')])

		expect(withOwnSaves(PAIR, own).sidecars).toEqual([NEF_XMP])
		expect(withOwnSaves(other, own)).toEqual(other)
	})
})
