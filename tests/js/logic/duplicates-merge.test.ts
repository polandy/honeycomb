// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateCopy } from '../../../src/logic/duplicates.ts'

import { describe, expect, it } from 'vitest'
import { keeperMerge, mergeIsEmpty } from '../../../src/logic/duplicates-merge.ts'
import { copy, file, group } from '../duplicates-fixtures.ts'

/** A group of three copies with the given facts; the keeper is the first. */
function merged(...facts: Partial<DuplicateCopy>[]) {
	const copies = facts.map((over, index) => ({ ...copy(index + 1, file(`c${index}.jpg`)), ...over }))
	return keeperMerge(group('g', { copies }), 0)
}

describe('keeperMerge', () => {
	// spec: DUPLICATES-006.1
	it('picks the keeper when a removed copy is picked and none rejected', () => {
		expect(merged({}, { flag: 'picked' }, { flag: 'unflagged' }).decision).toEqual({ flag: 'picked' })
	})

	// spec: DUPLICATES-006.1
	it('rejects the keeper when a removed copy is rejected and none picked', () => {
		expect(merged({ flag: null }, { flag: 'rejected' }).decision).toEqual({ flag: 'rejected' })
	})

	// spec: DUPLICATES-006.1
	it('merges no flag when one copy is picked and another rejected', () => {
		expect(merged({ flag: 'picked' }, { flag: 'rejected' }).decision).toEqual({})
	})

	// spec: DUPLICATES-006.1
	it('turns Keep RAW on when any copy has it, and never off', () => {
		expect(merged({}, { keepRaw: true }).decision).toEqual({ keepRaw: true })
		expect(merged({ keepRaw: true }, {}).decision).toEqual({})
	})

	// spec: DUPLICATES-006.1
	it('takes the highest rating and never lowers the keeper', () => {
		expect(merged({ rating: 2 }, { rating: 4 }, { rating: 3 }).decision).toEqual({ rating: 4 })
		expect(merged({ rating: 5 }, { rating: 1 }).decision).toEqual({})
		expect(merged({ rating: null }, { rating: null }).decision).toEqual({})
	})

	// spec: DUPLICATES-006.1
	it('keeps the keeper colour label, else takes the first of the others', () => {
		expect(merged({ colourLabel: 'red' }, { colourLabel: 'blue' }).decision).toEqual({})
		expect(merged({}, { colourLabel: null }, { colourLabel: 'green' }, { colourLabel: 'blue' }).decision).toEqual({ colourLabel: 'green' })
		expect(merged({}, { colourLabel: 'no-colour' }).decision).toEqual({})
	})

	// spec: DUPLICATES-006.1
	it('adds the tags of the other copies the keeper lacks, each once', () => {
		const merge = merged({ tags: ['Places/Italy'] }, { tags: ['Places/Italy', 'People/Ann'] }, { tags: ['People/Ann', 'Trips/2024'] })

		expect(merge.tags).toEqual(['People/Ann', 'Trips/2024'])
	})

	// spec: DUPLICATES-006.1
	it('takes the keeper by its index, not the first copy', () => {
		const copies = [{ ...copy(1, file('a.jpg')), rating: 5, tags: ['A'] }, { ...copy(2, file('b.jpg')), rating: 1 }]

		expect(keeperMerge(group('g', { copies }), 1)).toEqual({ decision: { rating: 5 }, tags: ['A'] })
	})

	// spec: DUPLICATES-006.1
	it('is empty when the keeper holds everything already', () => {
		expect(mergeIsEmpty(merged({ rating: 3, tags: ['A'], keepRaw: true, flag: 'picked' }, { rating: 3, tags: ['A'], flag: 'picked' }))).toBe(true)
		expect(mergeIsEmpty(merged({}, { tags: ['A'] }))).toBe(false)
		expect(mergeIsEmpty(merged({}, { rating: 1 }))).toBe(false)
	})

	it('throws for a keeper index outside the group', () => {
		expect(() => keeperMerge(group('g'), 5)).toThrow(RangeError)
	})
})
