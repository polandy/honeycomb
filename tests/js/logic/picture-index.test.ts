// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { pictureIndex } from '../../../src/logic/picture-index.ts'
import { listingEntry, picturesOf } from './listing-entries.ts'

describe('pictureIndex', () => {
	it('maps the RAW, the photo and the sidecar of a picture to it', () => {
		const [first, second] = picturesOf([listingEntry(1, '/A/IMG_1.NEF'), listingEntry(2, '/A/IMG_1.jpg'), listingEntry(3, '/A/IMG_1.NEF.xmp'), listingEntry(4, '/A/IMG_2.jpg')])
		const index = pictureIndex([first!, second!])

		expect([1, 2, 3, 4].map((fileId) => index.get(fileId))).toEqual([first, first, first, second])
		expect(index.size).toBe(4)
	})

	it('has no picture for a file id of none, nor for an empty listing', () => {
		expect(pictureIndex(picturesOf([listingEntry(1, '/A/IMG_1.jpg')])).get(2)).toBeUndefined()
		expect(pictureIndex([]).size).toBe(0)
	})

	it('maps a file id to the picture it is a member of before one it is a sidecar of, and a shared sidecar to the first picture listed', () => {
		const [one, two] = picturesOf([listingEntry(1, '/A/IMG_1.jpg'), listingEntry(2, '/A/IMG_2.jpg')])
		const shared = listingEntry(3, '/A/IMG.xmp')
		const first = { ...one!, sidecars: [listingEntry(2, '/A/IMG_2.jpg'), shared] }
		const second = { ...two!, sidecars: [shared] }
		const index = pictureIndex([first, second])

		expect([index.get(1), index.get(2), index.get(3)]).toEqual([first, second, first])
	})

	it('finds a moved picture under its new file ids and not under its old ones', () => {
		const [before] = picturesOf([listingEntry(1, '/A/IMG_1.NEF'), listingEntry(2, '/A/IMG_1.jpg')])
		const [after] = picturesOf([listingEntry(11, '/B/IMG_1.NEF'), listingEntry(12, '/B/IMG_1.jpg')])
		const moved = pictureIndex([after!])

		expect(pictureIndex([before!]).get(1)).toBe(before)
		expect([moved.get(11), moved.get(12)]).toEqual([after, after])
		expect([moved.get(1), moved.get(2)]).toEqual([undefined, undefined])
	})
})
