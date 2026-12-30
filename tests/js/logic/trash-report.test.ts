// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { filesOf } from '../../../src/logic/delete-summary.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../../../src/logic/pairing.ts'
import { followReplaced, isUnkeptFailure, serverFailure, withoutFiles } from '../../../src/logic/trash-report.ts'
import { listingEntry, pictureOf, picturesOf } from './listing-entries.ts'

const ENTRIES = [
	listingEntry(1, '/Trip/IMG_1.CR3', { mime: 'image/x-dcraw', size: 20 }),
	listingEntry(2, '/Trip/IMG_1.JPG', { size: 5 }),
	listingEntry(3, '/Trip/IMG_1.xmp', { size: 1 }),
	listingEntry(4, '/Trip/IMG_2.JPG', { size: 7 }),
	listingEntry(5, '/Trip/IMG_3.JPG', { size: 9 }),
]
const [PAIR, SINGLE, OTHER] = picturesOf(ENTRIES) as [ReturnType<typeof pictureOf>, ReturnType<typeof pictureOf>, ReturnType<typeof pictureOf>]

describe('withoutFiles', () => {
	// spec: DELETE-002.9
	it('keeps an untouched picture as it is and drops a picture whose files all went', () => {
		const { pictures, replaced } = withoutFiles([PAIR, SINGLE, OTHER], new Set([4]), DEFAULT_PAIRING_SETTINGS)

		expect(pictures).toEqual([PAIR, OTHER])
		expect(pictures[0]).toBe(PAIR)
		expect(replaced).toEqual(new Map([[SINGLE, null]]))
	})

	// spec: DELETE-002.9
	it('pairs again what is left of a picture, so a pair that lost a member shows as a single with its sidecar', () => {
		const { pictures, replaced } = withoutFiles([PAIR, SINGLE], new Set([2]), DEFAULT_PAIRING_SETTINGS)

		expect(pictures[0]).toMatchObject({ raw: ENTRIES[0], rendered: null, sidecars: [ENTRIES[2]] })
		expect(pictures[1]).toBe(SINGLE)
		expect(replaced.get(PAIR)).toBe(pictures[0])
	})

	// spec: DELETE-002.9
	it('drops a picture that only kept its sidecars', () => {
		const { pictures } = withoutFiles([PAIR], new Set(filesOf(PAIR).filter((file) => file.role !== 'sidecar').map((file) => file.entry.fileId)), DEFAULT_PAIRING_SETTINGS)

		expect(pictures).toEqual([])
	})
})

describe('followReplaced', () => {
	const PAIRED_AGAIN = pictureOf(ENTRIES[0]!)

	// spec: DELETE-002.8
	it('keeps the shown picture, or shows what replaced it', () => {
		expect(followReplaced([PAIR, SINGLE, OTHER], 2, new Map([[SINGLE, null]]))).toEqual({ pictures: [PAIR, OTHER], index: 1 })
		expect(followReplaced([PAIR, SINGLE], 0, new Map([[PAIR, PAIRED_AGAIN]]))).toEqual({ pictures: [PAIRED_AGAIN, SINGLE], index: 0 })
	})

	// spec: DELETE-002.8
	it('shows the next picture when the shown one went, the previous at the end, and an empty snapshot when none is left', () => {
		expect(followReplaced([PAIR, SINGLE, OTHER], 1, new Map([[SINGLE, null]]))).toEqual({ pictures: [PAIR, OTHER], index: 1 })
		expect(followReplaced([PAIR, SINGLE], 1, new Map([[SINGLE, null]]))).toEqual({ pictures: [PAIR], index: 0 })
		expect(followReplaced([SINGLE], 0, new Map([[SINGLE, null]]))).toEqual({ pictures: [], index: 0 })
	})
})

describe('serverFailure and isUnkeptFailure', () => {
	// spec: DELETE-005.13, DELETE-005.14
	it('keeps a known reason, turns an unknown one into failed and tells the unkept ones', () => {
		expect(serverFailure('locked')).toBe('locked')
		expect(serverFailure('trashed')).toBe('failed')
		expect(isUnkeptFailure('tooLarge')).toBe(true)
		expect(isUnkeptFailure('noTrashBin')).toBe(true)
		expect(isUnkeptFailure('locked')).toBe(false)
	})
})
