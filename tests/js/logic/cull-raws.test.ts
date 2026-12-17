// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../src/logic/decision.ts'
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { cullRaws, offersRaws, RAW_CHOICE, rawsChoiceMissing } from '../../../src/logic/cull-raws.ts'
import { UNDECIDED } from '../../../src/logic/decision.ts'

function entry(fileId: number, name: string, size: number): ListingEntry {
	return { fileId, name, path: `/Trip/${name}`, size, etag: `e${fileId}` } as ListingEntry
}

function pair(id: number, rawSize = 1000): Picture<ListingEntry> {
	return { raw: entry(id, `P${id}.NEF`, rawSize), rendered: entry(id + 100, `P${id}.jpg`, 10), sidecars: [], folder: '/Trip' } as unknown as Picture<ListingEntry>
}

function single(id: number, member: 'raw' | 'rendered'): Picture<ListingEntry> {
	return { raw: member === 'raw' ? entry(id, `S${id}.NEF`, 500) : null, rendered: member === 'rendered' ? entry(id, `S${id}.jpg`, 10) : null, sidecars: [], folder: '/Trip' } as unknown as Picture<ListingEntry>
}

const MARKS = (marked: ReadonlySet<Picture<ListingEntry>>, rejected: ReadonlySet<Picture<ListingEntry>> = new Set()) => (picture: Picture<ListingEntry>): Decision => ({ ...UNDECIDED, keepRaw: marked.has(picture), flag: rejected.has(picture) ? 'rejected' : 'unflagged' })

describe('cullRaws', () => {
	// spec: FOLDERS-008.26
	it('counts the removable pairs and never a Keep RAW pair', () => {
		const [a, b, c] = [pair(1, 1000), pair(2, 2000), pair(3, 4000)]

		const raws = cullRaws([a, b, c, single(9, 'rendered')], MARKS(new Set([b])))

		expect(raws.removable).toEqual([a, c])
		expect(raws).toMatchObject({ photos: 2, files: 2, bytes: 5000, kept: 1, rawOnly: 0, rejected: 0 })
	})

	// spec: FOLDERS-008.26
	it('names the RAW-only photos and rejected pairs that stay', () => {
		const rejected = pair(2)

		const raws = cullRaws([pair(1), rejected, single(7, 'raw')], MARKS(new Set(), new Set([rejected])))

		expect(raws).toMatchObject({ photos: 1, rawOnly: 1, rejected: 1, kept: 0 })
	})

	// spec: FOLDERS-008.31
	it.each([
		['a JPEG-only folder', [single(1, 'rendered'), single(2, 'rendered')], new Set<number>()],
		['a folder of Keep RAW pairs only', [pair(1), pair(2)], new Set([0, 1])],
		['a RAW-only folder', [single(1, 'raw')], new Set<number>()],
		['an empty folder', [], new Set<number>()],
	])('offers no RAW section for %s', (_, pictures, marked) => {
		const raws = cullRaws(pictures, MARKS(new Set([...marked].map((index) => pictures[index]!))))

		expect(raws.photos).toBe(0)
		expect(raws.removable).toEqual([])
		expect(offersRaws(raws)).toBe(false)
	})

	// spec: FOLDERS-008.31
	it('offers the section for one removable pair', () => {
		expect(offersRaws(cullRaws([pair(1)], MARKS(new Set())))).toBe(true)
	})
})

describe('rawsChoiceMissing', () => {
	// spec: FOLDERS-008.27
	it('holds the primary button only while a shown section has no choice', () => {
		expect(rawsChoiceMissing(true, null)).toBe(true)
		expect(rawsChoiceMissing(false, null)).toBe(false)
		for (const choice of Object.values(RAW_CHOICE)) {
			expect(rawsChoiceMissing(true, choice)).toBe(false)
		}
	})
})
