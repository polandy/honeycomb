// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { XmpCacheRow } from '../../../src/logic/xmp-cache.ts'

import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { editlessSources, embeddedRow, pictureState, sidecarRow, staleSources, XMP_READER, xmpCacheSources } from '../../../src/logic/xmp-cache.ts'
import { serializeXmp } from '../../../src/logic/xmp/serialize.ts'
import { listingEntry, pictureOf } from './listing-entries.ts'
import { CANONICAL_TIME, fixtureBytes, packetOf, seq } from './xmp/xmp-builders.ts'

const NEF = listingEntry(1, '/P/IMG_0001.NEF', { mime: 'image/x-nikon-nef' })
const JPG = listingEntry(2, '/P/IMG_0001.JPG', { mtime: 50 })
const RAW_SIDECAR = listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 100 })
const JPEG_SIDECAR = listingEntry(12, '/P/IMG_0001.JPG.xmp', { mtime: 100 })
const PAIR = pictureOf(NEF, JPG, RAW_SIDECAR)
const ALONE = pictureOf(listingEntry(3, '/P/B.JPG'))

/** The bytes of a packet with the properties. */
function bytesOf(properties: Parameters<typeof packetOf>[0]): Uint8Array {
	return serializeXmp(packetOf(properties), CANONICAL_TIME)
}

/** A read sidecar row of the file with the values, the rest stating nothing. */
function row(fileId: number, values: Partial<XmpCacheRow> = {}): XmpCacheRow {
	return { fileId, kind: 'sidecar', etag: `etag-${fileId}`, reader: XMP_READER, state: 'read', reason: null, rating: null, flag: null, colourLabel: null, keepRaw: null, orientation: null, edit: null, tags: null, ...values }
}

/** The rows by file id. */
function byId(...rows: XmpCacheRow[]): Map<number, XmpCacheRow> {
	return new Map(rows.map((each) => [each.fileId, each]))
}

describe('xmpCacheSources', () => {
	// spec: XMP-006.7
	it('names each listed sidecar and each counted embedded XMP once', () => {
		const shared = listingEntry(13, '/P/IMG_0001.xmp')
		const both = pictureOf(NEF, JPG, RAW_SIDECAR, shared)

		expect(xmpCacheSources([PAIR, ALONE, both]).map(({ kind, entry }) => [kind, entry.fileId])).toEqual([
			['sidecar', 11],
			['embedded', 2],
			['embedded', 3],
			['sidecar', 13],
		])
	})
})

describe('xmpCacheSources: a JPEG newer than its sidecar', () => {
	// spec: XMP-003.51
	it('names the JPEG whose embedded XMP is to be compared, only while it is newer than every sidecar', () => {
		const newer = pictureOf(listingEntry(4, '/P/C.JPG', { mtime: 300 }), listingEntry(14, '/P/C.JPG.xmp', { mtime: 100 }))
		const older = pictureOf(listingEntry(5, '/P/D.JPG', { mtime: 100 }), listingEntry(15, '/P/D.JPG.xmp', { mtime: 100 }))

		expect(xmpCacheSources([newer, older]).map(({ kind, entry }) => [kind, entry.fileId])).toEqual([['sidecar', 14], ['embedded', 4], ['sidecar', 15]])
	})
})

describe('staleSources', () => {
	// spec: XMP-006.7
	it('keeps the sources without a row, with another ETag or read by an older reader', () => {
		const sources = xmpCacheSources([pictureOf(listingEntry(4, '/P/C.JPG'), listingEntry(14, '/P/C.JPG.xmp')), pictureOf(listingEntry(5, '/P/D.JPG'), listingEntry(15, '/P/D.JPG.xmp')), pictureOf(listingEntry(6, '/P/E.JPG'), listingEntry(16, '/P/E.JPG.xmp')), pictureOf(listingEntry(7, '/P/F.JPG'), listingEntry(17, '/P/F.JPG.xmp'))])
		const rows = byId(row(14, { etag: 'old' }), row(15, { reader: 2 }), row(16))

		expect(staleSources(sources, rows).map(({ entry }) => entry.fileId)).toEqual([14, 15, 17])
	})

	// spec: XMP-006.7
	it('reads again the row of a reader newer than this page\'s', () => {
		const sources = xmpCacheSources([pictureOf(JPG, JPEG_SIDECAR)])

		expect(staleSources(sources, byId(row(12, { reader: XMP_READER + 1 }))).map(({ entry }) => entry.fileId)).toEqual([12])
		expect(editlessSources(sources, byId(row(12, { reader: XMP_READER + 1 })))).toEqual([])
	})

	// spec: XMP-006.7
	it('reads again the rows of reader 1, which held a rating of -1 without its reject', () => {
		const sources = xmpCacheSources([pictureOf(listingEntry(4, '/P/C.JPG'), listingEntry(14, '/P/C.JPG.xmp'))])

		expect(staleSources(sources, byId(row(14, { rating: -1, reader: 1 }))).map(({ entry }) => entry.fileId)).toEqual([14])
		expect(sidecarRow(14, 'etag-14', bytesOf({ 'xmp:Rating': '-1' }))).toMatchObject({ reader: XMP_READER, flag: 'rejected' })
	})
})

describe('sidecarRow', () => {
	// spec: XMP-006.7, XMP-006.10
	it('holds what the sidecar states, null for what it does not, and Keep RAW without the pair rule', () => {
		const bytes = bytesOf({ 'xmp:Rating': '4', 'honeycomb:KeepRaw': 'True', 'digiKam:TagsList': seq(['Places/Rome', 'Trip']) })

		expect(sidecarRow(11, 'new', bytes)).toEqual(row(11, { etag: 'new', rating: 4, keepRaw: true, tags: ['Places/Rome', 'Trip'] }))
		expect(sidecarRow(11, 'e', bytesOf({}))).toEqual(row(11, { etag: 'e' }))
	})

	// spec: XMP-006.7, XMP-003.33
	it('stores a refused sidecar with its reason and no values', () => {
		expect(sidecarRow(11, 'e', fixtureBytes('refused/doctype.xmp'))).toEqual(row(11, { etag: 'e', state: 'refused', reason: 'doctype' }))
	})

	// spec: TAGS-002.5
	it('leaves out a tag the cache cannot hold', () => {
		const long = 'x'.repeat(256)
		const leftOut: string[] = []

		expect(sidecarRow(11, 'e', bytesOf({ 'digiKam:TagsList': seq(['Anna', long]) }), (tag) => leftOut.push(tag))).toMatchObject({ tags: ['Anna'] })
		expect(leftOut).toEqual([long])
	})
})

describe('embeddedRow', () => {
	// spec: XMP-006.7, XMP-003.22
	it('holds the embedded XMP under the JPEG\'s ETag, none when there is none, and no row when it was not read', () => {
		expect(embeddedRow(JPG, { result: 'read', bytes: bytesOf({ 'xmp:Rating': '2' }) })).toEqual(row(2, { kind: 'embedded', rating: 2 }))
		expect(embeddedRow(JPG, { result: 'none' })).toEqual(row(2, { kind: 'embedded', state: 'none' }))
		expect(embeddedRow(JPG, { result: 'notPermitted' })).toBeNull()
	})
})

describe('pictureState', () => {
	// spec: XMP-003.34, XMP-006.7
	it('takes the decision of the newest sidecar by the listing\'s time, a tie going to the RAW member\'s, and the pair rule for Keep RAW', () => {
		const both = pictureOf(NEF, JPG, RAW_SIDECAR, JPEG_SIDECAR)

		expect(pictureState(both, byId(row(11, { rating: 3, keepRaw: true }), row(12, { rating: 5 }))).decision).toEqual({ ...UNDECIDED, rating: 3, keepRaw: true })
		expect(pictureState(pictureOf(JPG, JPEG_SIDECAR), byId(row(12, { flag: 'rejected', keepRaw: true }))).decision).toEqual({ ...UNDECIDED, flag: 'rejected' })
	})

	// spec: XMP-003.4
	it('is undecided without a row read, and warns about the refused and disagreeing sidecars', () => {
		const both = pictureOf(NEF, JPG, listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 200 }), JPEG_SIDECAR)

		expect(pictureState(PAIR, new Map())).toEqual({ decision: UNDECIDED, stated: { flag: null, keepRaw: null }, tags: [], warnings: [], ratingOnlyReject: false, staleSidecar: false, orientation: null, edit: null })
		expect(pictureState(both, byId(row(11, { rating: 3 }), row(12, { state: 'refused', reason: 'malformed' }))).warnings).toEqual([{ fileId: 12, reason: 'malformed' }])
		expect(pictureState(both, byId(row(11, { rating: 3 }), row(12, { rating: 1 }))).warnings).toEqual([{ fileId: 12, reason: 'disagrees' }])
	})

	// spec: XMP-003.51
	it('flags a sidecar whose decision the newer JPEG\'s embedded decision contradicts, and none that agrees, is older or has no row', () => {
		const newerJpeg = pictureOf(listingEntry(2, '/P/IMG_0001.JPG', { mtime: 300 }), JPEG_SIDECAR)
		const embedded = (values: Partial<XmpCacheRow>) => row(2, { kind: 'embedded', ...values })

		const stale = pictureState(newerJpeg, byId(embedded({ flag: 'rejected' }), row(12, { flag: 'picked' })))
		expect(stale.staleSidecar).toBe(true)
		expect(stale.decision.flag).toBe('picked')
		expect(pictureState(newerJpeg, byId(embedded({ rating: 2 }), row(12, { rating: 2 }))).staleSidecar).toBe(false)
		expect(pictureState(newerJpeg, byId(embedded({ state: 'none' }), row(12, { rating: 2 }))).staleSidecar).toBe(false)
		expect(pictureState(newerJpeg, byId(row(12, { rating: 2 }))).staleSidecar).toBe(false)
		expect(pictureState(pictureOf(JPG, JPEG_SIDECAR), byId(embedded({ rating: 2 }), row(12, { rating: 3 }))).staleSidecar).toBe(false)
	})

	// spec: XMP-001.8, DELETE-002.32
	it('flags a reject that only the winning sidecar\'s rating -1 states', () => {
		const both = pictureOf(NEF, JPG, listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 200 }), JPEG_SIDECAR)
		const derived = row(11, { rating: -1, flag: 'rejected' })

		expect(pictureState(PAIR, byId(derived))).toMatchObject({ decision: { ...UNDECIDED, flag: 'rejected' }, ratingOnlyReject: true })
		expect(pictureState(PAIR, byId(row(11, { flag: 'rejected' }))).ratingOnlyReject).toBe(false)
		expect(pictureState(both, byId(derived, row(12, { flag: 'rejected' }))).ratingOnlyReject).toBe(true)
		expect(pictureState(both, byId(row(11, { flag: 'rejected' }), row(12, { rating: -1, flag: 'rejected' }))).ratingOnlyReject).toBe(false)
	})

	// spec: TAGS-002.2, TAGS-002.15, XMP-003.22
	it('unites the tags of the sidecars and the embedded XMP, the embedded XMP deciding at the JPEG\'s time', () => {
		const rows = byId(row(11, { rating: 1, tags: ['Places/Lisbon'] }), row(2, { kind: 'embedded', rating: 4, tags: ['People/Anna'] }), row(3, { kind: 'embedded', state: 'none' }))

		expect(pictureState(PAIR, rows)).toEqual({ decision: { ...UNDECIDED, rating: 1 }, stated: { flag: null, keepRaw: null }, tags: ['People/Anna', 'Places/Lisbon'], warnings: [{ fileId: 2, reason: 'disagrees' }], ratingOnlyReject: false, staleSidecar: false, orientation: null, edit: null })
		expect(pictureState(ALONE, rows)).toEqual({ decision: UNDECIDED, stated: { flag: null, keepRaw: null }, tags: [], warnings: [], ratingOnlyReject: false, staleSidecar: false, orientation: null, edit: null })
	})

	// spec: XMP-003.61
	it('names the flag and Keep RAW the deciding sidecar itself states', () => {
		const both = pictureOf(NEF, JPG, listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: 200 }), JPEG_SIDECAR)

		expect(pictureState(both, byId(row(11, { flag: 'unflagged' }), row(12, { flag: 'picked', keepRaw: true }))).stated).toEqual({ flag: 'unflagged', keepRaw: null })
	})

	// spec: TAGS-002.17
	it('shows no tags while the embedded XMP has no row', () => {
		expect(pictureState(PAIR, byId(row(11, { rating: 3, tags: ['Places/Lisbon'] }))).tags).toEqual([])
	})
})

describe('the edit of a picture', () => {
	const EDIT = '{"crs:Exposure2012":"+0.65","crs:HasSettings":"True"}'
	const EDITED = bytesOf({ 'crs:HasSettings': 'True', 'crs:Exposure2012': '+0.65' })
	const both = (rawTime: number, jpegTime: number) => pictureOf(NEF, JPG, listingEntry(11, '/P/IMG_0001.NEF.xmp', { mtime: rawTime }), listingEntry(12, '/P/IMG_0001.JPG.xmp', { mtime: jpegTime }))

	// spec: EDIT-001.16
	it('is in the row of its sidecar, null where the sidecar has none or is refused', () => {
		expect(sidecarRow(11, 'e', EDITED)).toEqual(row(11, { etag: 'e', edit: EDIT }))
		expect(sidecarRow(11, 'e', bytesOf({ 'xmp:Rating': '3' })).edit).toBeNull()
		expect(sidecarRow(11, 'e', fixtureBytes('refused/doctype.xmp')).edit).toBeNull()
	})

	// spec: EDIT-001.16
	it('is never in the row of an embedded XMP', () => {
		expect(embeddedRow(JPG, { result: 'read', bytes: EDITED })).toEqual(row(2, { kind: 'embedded' }))
	})

	// spec: EDIT-001.16, XMP-006.15
	it('is missing from a sidecar\'s row of reader 3, whose decision counts', () => {
		const sources = xmpCacheSources([pictureOf(JPG, JPEG_SIDECAR)])
		const idsOf = (rows: ReadonlyMap<number, XmpCacheRow>) => [staleSources(sources, rows), editlessSources(sources, rows)].map((found) => found.map(({ entry }) => entry.fileId))

		expect(idsOf(byId(row(12, { reader: 3 })))).toEqual([[], [12]])
		expect(idsOf(byId(row(12, { reader: 4 })))).toEqual([[], []])
		expect(idsOf(byId(row(12, { reader: 3, etag: 'old' })))).toEqual([[12], []])
		expect(idsOf(new Map())).toEqual([[12], []])
	})

	// spec: XMP-006.15
	it('is not missed from an embedded XMP\'s row of reader 3, which never holds one', () => {
		const sources = xmpCacheSources([pictureOf(JPG)])
		const rows = byId(row(2, { kind: 'embedded', reader: 3 }))

		expect(staleSources(sources, rows)).toEqual([])
		expect(editlessSources(sources, rows)).toEqual([])
	})

	// spec: EDIT-001.16
	it('is the sidecar\'s also when a newer JPEG\'s embedded XMP decides the rest', () => {
		const pair = pictureOf(NEF, listingEntry(2, '/P/IMG_0001.JPG', { mtime: 300 }), RAW_SIDECAR)

		expect(pictureState(pair, byId(row(11, { rating: 1, edit: EDIT }), row(2, { kind: 'embedded', rating: 4 })))).toMatchObject({ decision: { rating: 4 }, edit: EDIT })
	})

	// spec: EDIT-001.16
	it('is the newest read sidecar\'s, also when that one has none, a tie going to the RAW member\'s', () => {
		const raw = row(11, { edit: '{"crs:Contrast2012":"+11"}' })
		const jpeg = row(12, { edit: '{"crs:Contrast2012":"+12"}' })

		expect(pictureState(both(100, 200), byId(raw, jpeg)).edit).toBe(jpeg.edit)
		expect(pictureState(both(200, 100), byId(raw, jpeg)).edit).toBe(raw.edit)
		expect(pictureState(both(100, 100), byId(raw, jpeg)).edit).toBe(raw.edit)
		expect(pictureState(both(100, 200), byId(raw, row(12))).edit).toBeNull()
		expect(pictureState(both(100, 200), byId(raw, row(12, { state: 'refused', reason: 'malformed' }))).edit).toBe(raw.edit)
	})
})

describe('the orientation of a picture', () => {
	// spec: LOUPE-004.3
	it('is the one the newest read source states, none where no source states one', () => {
		expect(sidecarRow(14, 'etag-14', bytesOf({ 'tiff:Orientation': '6' }))).toMatchObject({ orientation: 6 })
		expect(sidecarRow(14, 'etag-14', bytesOf({ 'xmp:Rating': '3' }))).toMatchObject({ orientation: null })
	})
})
