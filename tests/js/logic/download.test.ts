// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { downloadIds } from '../../../src/logic/download.ts'
import { listingEntry, picturesOf } from './listing-entries.ts'

const PICTURES = picturesOf([
	listingEntry(1, '/A/IMG_1.JPG'),
	listingEntry(2, '/A/IMG_1.NEF'),
	listingEntry(3, '/A/IMG_1.NEF.xmp'),
	listingEntry(4, '/B/IMG_2.JPG'),
])

describe('downloadIds', () => {
	// spec: DOWNLOAD-001.16
	it('sends each picture\'s photo files, RAW first, and its sidecars only when asked', () => {
		expect(downloadIds(PICTURES, false)).toEqual([[2, 1], [4]])
		expect(downloadIds(PICTURES, true)).toEqual([[2, 1, 3], [4]])
	})

	it('sends nothing for no pictures', () => {
		expect(downloadIds([], true)).toEqual([])
	})
})
