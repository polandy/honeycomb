// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { describe, expect, it } from 'vitest'
import { COPY_BIG_JOB, copyConflicts, copyIsBig, copyRequest, planCopy, retryPictures, suffixedNames } from '../../../src/logic/copy-plan.ts'
import { listingEntry, picturesOf } from './listing-entries.ts'

const [FULL, JPEG_ONLY, RAW_ONLY] = picturesOf([
	listingEntry(1, '/In/A.RAF', { mime: 'image/x-fuji-raf', size: 100, etag: 'e1' }),
	listingEntry(2, '/In/A.JPG', { size: 10, etag: 'e2' }),
	listingEntry(3, '/In/A.RAF.xmp', { size: 1, etag: 'e3' }),
	listingEntry(4, '/In/B.JPG', { size: 20, etag: 'e4' }),
	listingEntry(5, '/In/C.RAF', { mime: 'image/x-fuji-raf', size: 200, etag: 'e5' }),
]) as [Picture<ListingEntry>, Picture<ListingEntry>, Picture<ListingEntry>]

const ALL = [FULL, JPEG_ONLY, RAW_ONLY]

describe('planCopy', () => {
	// spec: MOVE-006.27
	it('copies every file of a photo for the whole mode', () => {
		const plan = planCopy(ALL, 'whole')

		expect(plan.sent.map((each) => each.files.map((file) => file.kind))).toEqual([['raw', 'rendered', 'sidecar'], ['rendered'], ['raw']])
		expect(plan).toMatchObject({ files: 5, bytes: 331, nothing: [] })
	})
	// spec: MOVE-006.27
	it('copies the RAW and its sidecar for the raw mode and names the photo with no RAW', () => {
		const plan = planCopy(ALL, 'raw')

		expect(plan.sent.map((each) => each.files.map((file) => file.kind))).toEqual([['raw', 'sidecar'], ['raw']])
		expect(plan).toMatchObject({ files: 3, bytes: 301, nothing: [JPEG_ONLY] })
	})
	// spec: MOVE-006.27
	it('copies the rendered files only for the jpeg mode, no sidecar', () => {
		const plan = planCopy(ALL, 'jpeg')

		expect(plan.sent.map((each) => each.files.map((file) => file.name))).toEqual([['A.JPG'], ['B.JPG']])
		expect(plan).toMatchObject({ files: 2, bytes: 30, nothing: [RAW_ONLY] })
	})
	// spec: MOVE-006.27
	it('plans nothing for no photo', () => {
		expect(planCopy([], 'whole')).toEqual({ sent: [], nothing: [], files: 0, bytes: 0 })
	})
})

describe('copyRequest', () => {
	// spec: MOVE-006.27
	it('names each file by id, ETag and kind, the photos in the order planned', () => {
		expect(copyRequest(planCopy([FULL], 'whole'))).toEqual([
			{ files: [{ fileId: 1, etag: 'e1', kind: 'raw' }, { fileId: 2, etag: 'e2', kind: 'rendered' }, { fileId: 3, etag: 'e3', kind: 'sidecar' }] },
		])
	})
})

describe('suffixedNames', () => {
	// spec: MOVE-006.28
	it('gives the whole photo the smallest free suffix from 2', () => {
		const names = ['A.RAF', 'A.JPG', 'A.RAF.xmp']

		expect(suffixedNames('A', names, new Set(['A.JPG', 'A (2).RAF']))).toEqual(['A (3).RAF', 'A (3).JPG', 'A (3).RAF.xmp'])
	})
	// spec: MOVE-006.28
	it('counts past 9 by value, not as text', () => {
		const taken = new Set(Array.from({ length: 9 }, (_, index) => `A (${index + 2}).JPG`).concat('A.JPG'))

		expect(suffixedNames('A', ['A.JPG'], taken)).toEqual(['A (11).JPG'])
	})
	// spec: MOVE-006.28
	it('suffixes a name that does not start with the base name before its last dot', () => {
		expect(suffixedNames('A', ['Other.v2.JPG'], new Set(['Other.v2.JPG']))).toEqual(['Other.v2 (2).JPG'])
	})
})

describe('copyConflicts', () => {
	// spec: MOVE-006.28
	it('counts the photos whose names are taken and shows the new names of the first', () => {
		const plan = planCopy([FULL, JPEG_ONLY], 'whole')
		const found = copyConflicts(plan, ['A.JPG', 'A (2).RAF'])

		expect(found.photos).toEqual([plan.sent[0]])
		expect(found.example).toEqual([{ from: 'A.RAF', to: 'A (3).RAF' }, { from: 'A.JPG', to: 'A (3).JPG' }, { from: 'A.RAF.xmp', to: 'A (3).RAF.xmp' }])
	})
	// spec: MOVE-006.28
	it('finds no conflict in an empty target', () => {
		expect(copyConflicts(planCopy(ALL, 'whole'), [])).toEqual({ photos: [], example: null })
	})
	// spec: MOVE-006.28
	it('only looks at the files of the chosen mode', () => {
		expect(copyConflicts(planCopy([FULL], 'jpeg'), ['A.RAF']).photos).toEqual([])
	})
})

describe('copyIsBig', () => {
	// spec: MOVE-006.32
	it('shows the strip from 20 photos', () => {
		expect(COPY_BIG_JOB).toBe(20)
		expect(copyIsBig(19)).toBe(false)
		expect(copyIsBig(20)).toBe(true)
	})
})

describe('retryPictures', () => {
	// spec: MOVE-006.34
	it('finds the photos of the view that hold a failed file, whichever file it was', () => {
		expect(retryPictures(ALL, new Set([3, 5]))).toEqual([FULL, RAW_ONLY])
	})
	// spec: MOVE-006.34
	it('finds nothing for a photo that is not in the view', () => {
		expect(retryPictures(ALL, new Set([99]))).toEqual([])
	})
})
