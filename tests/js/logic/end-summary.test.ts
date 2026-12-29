// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { attentionOf, endFacts, neighbourName, unshownIndexes } from '../../../src/logic/end-summary.ts'
import { listingEntry, pictureOf, picturesOf } from './listing-entries.ts'

const RAW = { mime: 'image/x-dcraw' }
const SIDECAR = { mime: 'application/octet-stream' }
/** A RAW+JPEG pair of the Owls folder with a sidecar: 20 + 5 + 1 bytes, taken at `time`. */
function pair(id: number, time: number): Picture<ListingEntry> {
	return picturesOf([
		listingEntry(id, `/Owls/IMG_${id}.CR3`, { ...RAW, size: 20, captureTime: time }),
		listingEntry(id + 1, `/Owls/IMG_${id}.JPG`, { size: 5, captureTime: time }),
		listingEntry(id + 2, `/Owls/IMG_${id}.CR3.xmp`, { ...SIDECAR, size: 1 }),
	])[0]!
}
const PAIRS = [pair(10, 300), pair(20, 100), pair(30, 200)]
const RAW_ONLY = pictureOf(listingEntry(40, '/Owls/IMG_40.NEF', { ...RAW, size: 30, captureTime: 400 }))
const JPEG_ONLY = pictureOf(listingEntry(50, '/Owls/IMG_50.JPG', { size: 7 }))
const OWLS = [...PAIRS, RAW_ONLY, JPEG_ONLY]
const rejectedOf = (...rejected: Picture<ListingEntry>[]) => (picture: Picture<ListingEntry>) => rejected.includes(picture)

describe('endFacts', () => {
	// spec: BROWSE-003.21
	it('counts the RAW photos that stay of all with a RAW, and the size now and after the rejects go, sidecars included', () => {
		const facts = endFacts(OWLS, rejectedOf(PAIRS[0]!, RAW_ONLY), [])

		expect(facts.raw).toEqual({ stay: 2, total: 4 })
		expect(facts.bytes).toEqual({ now: 3 * 26 + 30 + 7, after: 2 * 26 + 7 })
		expect(facts.deleting).toBeNull()
	})

	// spec: BROWSE-003.21
	it('reads no RAW for a folder without RAW, its size still counted', () => {
		const facts = endFacts([JPEG_ONLY], rejectedOf(JPEG_ONLY), [])

		expect(facts.raw).toEqual({ stay: 0, total: 0 })
		expect(facts.bytes).toEqual({ now: 7, after: 0 })
	})

	// spec: BROWSE-003.21
	it('reads all zero for an empty folder set', () => {
		expect(endFacts([], rejectedOf(), [])).toEqual({ raw: { stay: 0, total: 0 }, bytes: { now: 0, after: 0 }, deleting: null, kinds: { pairs: 0, rawOnly: 0, renderedOnly: 0 }, taken: null })
	})

	// spec: BROWSE-003.21
	it('sums the running delete of the open folders only, leaving out a finished one and other folders', () => {
		const runs = [
			{ folder: 'Owls', done: 64, total: 180 },
			{ folder: '/Owls/', done: 6, total: 10 },
			{ folder: '/Deer', done: 1, total: 50 },
		]

		expect(endFacts(OWLS, rejectedOf(), runs).deleting).toEqual({ done: 70, total: 190 })
		expect(endFacts(OWLS, rejectedOf(), [{ folder: '/Owls', done: 180, total: 180 }]).deleting).toBeNull()
		expect(endFacts(OWLS, rejectedOf(), [{ folder: '/Deer', done: 1, total: 50 }]).deleting).toBeNull()
	})

	// spec: BROWSE-003.26
	it('counts the file kinds and the capture range, a photo without a capture time left out', () => {
		const facts = endFacts(OWLS, rejectedOf(), [])

		expect(facts.kinds).toEqual({ pairs: 3, rawOnly: 1, renderedOnly: 1 })
		expect(facts.taken).toEqual({ from: 100, to: 400 })
		expect(endFacts([JPEG_ONLY], rejectedOf(), []).taken).toBeNull()
	})
})

describe('unshownIndexes', () => {
	// spec: BROWSE-003.23
	it('lists the indexes of the photos not shown yet, in order', () => {
		const shown = new Set([PAIRS[0], RAW_ONLY])

		expect(unshownIndexes(OWLS, (picture) => shown.has(picture))).toEqual([1, 2, 4])
		expect(unshownIndexes(OWLS, () => true)).toEqual([])
	})
})

describe('attentionOf', () => {
	// spec: BROWSE-003.22
	it('says nothing with everything shown and saved', () => {
		expect(attentionOf({ failed: false, pending: 0, unshown: [], openSeries: 0 })).toEqual([])
	})

	// spec: BROWSE-003.22
	it('orders a failed save first, then the open saves, then the photos not shown yet with the first of them', () => {
		expect(attentionOf({ failed: true, pending: 0, unshown: [4, 9], openSeries: 0 })).toEqual([
			{ kind: 'notSaved' },
			{ kind: 'notShown', count: 2, first: 4 },
		])
		expect(attentionOf({ failed: false, pending: 3, unshown: [7], openSeries: 0 })).toEqual([
			{ kind: 'saving', count: 3 },
			{ kind: 'notShown', count: 1, first: 7 },
		])
	})

	// spec: BROWSE-003.22
	it('reads a failure only once the open saves answered, as the save state does', () => {
		expect(attentionOf({ failed: true, pending: 2, unshown: [], openSeries: 0 })).toEqual([{ kind: 'saving', count: 2 }])
	})
})

describe('attentionOf: series', () => {
	// spec: BROWSE-003.33
	it('lists the series not done after the photos not shown yet', () => {
		expect(attentionOf({ failed: true, pending: 0, unshown: [4], openSeries: 2 })).toEqual([
			{ kind: 'notSaved' },
			{ kind: 'notShown', count: 1, first: 4 },
			{ kind: 'series', count: 2 },
		])
		expect(attentionOf({ failed: false, pending: 0, unshown: [], openSeries: 1 })).toEqual([{ kind: 'series', count: 1 }])
	})
})

describe('neighbourName', () => {
	// spec: BROWSE-003.25
	it('drops the leading words a neighbour shares with the open folder', () => {
		expect(neighbourName('Wedding 2026 – Reception', 'Wedding 2026 – Ceremony')).toBe('… Reception')
	})

	// spec: BROWSE-003.25
	it('keeps a name that shares nothing, a leading date that differs, and the last word of a name the open folder starts with', () => {
		expect(neighbourName('2026-10-13 Seiser Alm', '2026-10-12 Dolomites')).toBe('2026-10-13 Seiser Alm')
		expect(neighbourName('Trip', 'Trip 2')).toBe('Trip')
		expect(neighbourName('Trip day', 'Trip day')).toBe('… day')
	})
})
