// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { batchRemovals, batchTotals, isBatchable, suggestedIds } from '../../../src/logic/duplicates-batch.ts'
import { copy, file, group, keptCopy } from '../duplicates-fixtures.ts'

const kept = (map: Record<string, readonly number[]> = {}) => (each: { id: string, keeper: number | null }) => map[each.id] ?? (each.keeper === null ? [] : [each.keeper])

describe('isBatchable', () => {
	// spec: DUPLICATES-007.1
	it('takes a clear group with something to remove', () => {
		expect(isBatchable(group('a'), [0])).toBe(true)
	})

	// spec: DUPLICATES-007.1
	it('leaves out groups that need a decision, groups to check and groups where every copy is kept', () => {
		expect(isBatchable(group('a', { status: 'decide', keeper: null }), [])).toBe(false)
		expect(isBatchable(group('a', { status: 'check' }), [0])).toBe(false)
		expect(isBatchable(group('a'), [0, 1])).toBe(false)
		expect(isBatchable(group('a'), [])).toBe(false)
	})
})

describe('a copy that stays', () => {
	const only = group('a', { copies: [copy(1, file('a.jpg')), keptCopy(2, 'notPermitted', file('b.jpg'))] })
	const beside = group('b', { copies: [copy(3, file('c.jpg')), keptCopy(4, 'noTrashBin', file('d.jpg')), copy(5, file('e.jpg'))] })

	// spec: DUPLICATES-006.27, DUPLICATES-007.1
	it('leaves its group out of a batch when nothing else would go', () => {
		expect(isBatchable(only, [0])).toBe(false)
		expect(suggestedIds([only, beside], kept())).toEqual(['b'])
	})

	// spec: DUPLICATES-006.27
	it('is in no removal, also when its group is ticked', () => {
		expect(batchRemovals([only, beside], new Set(['a', 'b']), kept()).map((each) => [each.group.id, each.removed])).toEqual([['b', [2]]])
	})
})

describe('suggestedIds', () => {
	// spec: DUPLICATES-007.2
	it('names every batchable group, in list order', () => {
		const groups = [group('a'), group('b', { status: 'check' }), group('c'), group('d', { status: 'decide', keeper: null })]
		expect(suggestedIds(groups, kept())).toEqual(['a', 'c'])
	})

	// spec: DUPLICATES-007.2
	it('names none for an empty list or one with nothing batchable', () => {
		expect(suggestedIds([], kept())).toEqual([])
		expect(suggestedIds([group('a', { status: 'check' })], kept())).toEqual([])
	})
})

describe('batchRemovals', () => {
	// spec: DUPLICATES-007.3
	it('removes the copies not kept in each ticked batchable group, in list order, and no other', () => {
		const groups = [group('a'), group('b'), group('c', { status: 'check' })]

		const removals = batchRemovals(groups, new Set(['c', 'b', 'a']), kept({ b: [1] }))

		expect(removals.map((each) => [each.group.id, each.keeper, each.removed])).toEqual([['a', 0, [1]], ['b', 1, [0]]])
	})

	// spec: DUPLICATES-007.3
	it('is empty when nothing is ticked', () => {
		expect(batchRemovals([group('a')], new Set(), kept())).toEqual([])
	})
})

describe('batchTotals', () => {
	// spec: DUPLICATES-007.3
	it('counts groups, copies, files and bytes of the removed copies, sidecars included', () => {
		const groups = [
			group('a', { copies: [copy(1, file('a.jpg')), copy(2, { ...file('b.jpg'), size: 100 }, { ...file('b.jpg.xmp', 'sidecar'), size: 5 })] }),
			group('b', { copies: [copy(3, file('c.jpg')), copy(4, { ...file('d.jpg'), size: 7 }), copy(5, { ...file('e.jpg'), size: 8 })] }),
		]

		expect(batchTotals(batchRemovals(groups, new Set(['a', 'b']), kept()))).toEqual({ groups: 2, copies: 3, files: 4, bytes: 120 })
	})

	// spec: DUPLICATES-007.3
	it('is all zero for no removal', () => {
		expect(batchTotals([])).toEqual({ groups: 0, copies: 0, files: 0, bytes: 0 })
	})
})
