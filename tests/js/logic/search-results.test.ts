// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SearchMatch } from '../../../src/api/search.ts'

import { describe, expect, it } from 'vitest'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { resultPairing } from '../../../src/logic/search-results.ts'
import { listingEntry } from './listing-entries.ts'

/** How many of a picture's RAW and JPEG are present. */
const members = (picture: { raw: unknown, rendered: unknown }) => Number(picture.raw !== null) + Number(picture.rendered !== null)

/** A match of the photo `name` in `folder`, with a JPEG and, if `raw`, its RAW. */
function match(folder: string, name: string, fileId: number, raw = false): SearchMatch {
	const files = [listingEntry(fileId, `${folder}/${name}.JPG`), ...(raw ? [listingEntry(fileId + 1, `${folder}/${name}.CR3`)] : [])]
	return { root: '/Photos', folder, name, permissions: 31, files }
}

const DAY_1 = [match('/Photos/Day 1', 'IMG_1', 1, true), match('/Photos/Day 1', 'IMG_2', 3)]
const DAY_2 = match('/Photos/Day 2', 'IMG_1', 4)

describe('resultPairing', () => {
	it('pairs each match\'s files into one picture, in the walk order', () => {
		const pictures = resultPairing()([...DAY_1, DAY_2], DEFAULT_PAIRING_SETTINGS)

		expect(pictures.map((picture) => `${picture.folder}/${picture.baseName}:${members(picture)}`)).toEqual(['/Photos/Day 1/IMG_1:2', '/Photos/Day 1/IMG_2:1', '/Photos/Day 2/IMG_1:1'])
	})

	// spec: SEARCH-003.2
	it('appends the pictures of a later page after the earlier ones, which stay the same objects', () => {
		const pair = resultPairing()
		const before = pair(DAY_1, DEFAULT_PAIRING_SETTINGS)

		const after = pair([...DAY_1, DAY_2], DEFAULT_PAIRING_SETTINGS)

		expect(after.slice(0, 2)).toEqual(before)
		expect(after[0]).toBe(before[0])
		expect(after[1]).toBe(before[1])
		expect(after[2]!.folder).toBe('/Photos/Day 2')
	})

	it('pairs again when the pairing changes', () => {
		const pair = resultPairing()
		const before = pair(DAY_1, DEFAULT_PAIRING_SETTINGS)

		const after = pair(DAY_1, { ...DEFAULT_PAIRING_SETTINGS, rawExtensions: [] })

		expect(after[0]).not.toBe(before[0])
		expect(after.map(members)).toEqual([1, 1])
	})

	it('has no pictures for no matches', () => {
		expect(resultPairing()([], DEFAULT_PAIRING_SETTINGS)).toEqual([])
	})
})
