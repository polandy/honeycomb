// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { copyBytes, isSuggested, keepAll, keepInstead, keptCopies, removedBytes, toggleCopy, verdictOf } from '../../../src/logic/duplicates-choice.ts'
import { copy, file, group, keptCopy, lockedCopy } from '../duplicates-fixtures.ts'

const THREE = group('g', { keeper: 1, copies: [copy(1, file('a.jpg')), copy(2, file('b.jpg')), copy(3, file('c.jpg'))] })
const OPEN = group('o', { keeper: null, rule: null, status: 'decide', savedBytes: null, copies: [copy(1, file('a.jpg')), copy(2, file('b.jpg'))] })

describe('keptCopies', () => {
	// spec: DUPLICATES-005.3
	it('is the suggested keeper without an override, nothing for a group without one', () => {
		expect(keptCopies(THREE, undefined)).toEqual([1])
		expect(keptCopies(OPEN, undefined)).toEqual([])
	})

	// spec: DUPLICATES-005.3
	it('is the override when there is one', () => {
		expect(keptCopies(THREE, [0, 2])).toEqual([0, 2])
	})
})

describe('verdictOf', () => {
	// spec: DUPLICATES-005.2
	it('names keep and remove, and undecided while nothing is kept', () => {
		expect(verdictOf([1], 1)).toBe('keep')
		expect(verdictOf([1], 0)).toBe('remove')
		expect(verdictOf([], 0)).toBe('undecided')
	})

	// spec: DUPLICATES-006.13
	it('names a locked copy that is not kept locked, never remove, and a kept one keep', () => {
		expect(verdictOf([0], 1, true)).toBe('locked')
		expect(verdictOf([], 1, true)).toBe('locked')
		expect(verdictOf([1], 1, true)).toBe('keep')
	})
})

describe('a copy the server says stays', () => {
	const stays = group('s', { keeper: 0, copies: [copy(1, file('a.jpg')), keptCopy(2, 'notPermitted', file('b.jpg')), copy(3, file('c.jpg'))] })

	// spec: DUPLICATES-006.27
	it.each(['version', 'unreadable', 'notPermitted', 'noTrashBin', 'tooLarge'] as const)('is named %s, never remove or undecided', (reason) => {
		expect(verdictOf([0], 1, false, reason)).toBe(reason)
		expect(verdictOf([], 1, false, reason)).toBe(reason)
		expect(verdictOf([0], 1, true, reason)).toBe('locked')
	})

	// spec: DUPLICATES-006.27
	it.each(['notPermitted', 'noTrashBin', 'tooLarge'] as const)('reads keep when it is kept and stays for %s', (reason) => {
		expect(verdictOf([1], 1, false, reason)).toBe('keep')
	})

	// spec: DUPLICATES-002.21
	it.each(['version', 'unreadable'] as const)('still reads %s when it is the kept one of a group of versions', (reason) => {
		expect(verdictOf([1], 1, false, reason)).toBe(reason)
	})

	// spec: DUPLICATES-006.27
	it('frees nothing, whichever copy is kept', () => {
		expect(removedBytes(stays, [0])).toBe(10)
		expect(removedBytes(stays, [1])).toBe(20)
		expect(removedBytes(stays, [0, 2])).toBe(0)
	})
})

describe('removedBytes with a locked copy', () => {
	// spec: DUPLICATES-006.13
	it('frees only the copies that may go', () => {
		const locked = group('l', { keeper: 0, copies: [copy(1, file('a.jpg')), lockedCopy(2, 'Diashow Rom', file('b.jpg')), copy(3, file('c.jpg'))] })
		expect(removedBytes(locked, [0])).toBe(10)
	})
})

describe('keepInstead and keepAll', () => {
	// spec: DUPLICATES-005.4
	it('keeps exactly the chosen copy', () => {
		expect(keepInstead(2)).toEqual([2])
	})

	// spec: DUPLICATES-005.5
	it('keeps every copy', () => {
		expect(keepAll(THREE)).toEqual([0, 1, 2])
	})

	// spec: DUPLICATES-002.23
	it('leaves the versions out, which stay anyway, so the last copy kept is never one', () => {
		const versions = [keptCopy(1, 'version', file('a.jpg')), keptCopy(2, 'unreadable', file('b.jpg'))]

		expect(keepAll(group('v', { copies: [...versions, copy(3, file('c.jpg')), keptCopy(4, 'tooLarge', file('d.jpg'))] }))).toEqual([2, 3])
		expect(keepAll(group('v', { copies: versions }))).toEqual([0, 1])
	})
})

describe('toggleCopy', () => {
	// spec: DUPLICATES-005.3
	it('keeps a removed copy as well, in copy order', () => {
		expect(toggleCopy([2], 0)).toEqual([0, 2])
	})

	// spec: DUPLICATES-005.3
	it('removes one of several kept copies', () => {
		expect(toggleCopy([0, 2], 2)).toEqual([0])
	})

	// spec: DUPLICATES-005.3
	it('never removes the last kept copy', () => {
		expect(toggleCopy([1], 1)).toEqual([1])
	})

	// spec: DUPLICATES-005.3
	it('keeps the copy of a group that had no keeper', () => {
		expect(toggleCopy([], 1)).toEqual([1])
	})
})

describe('removedBytes', () => {
	const sized = group('s', { copies: [copy(1, { ...file('a.jpg'), size: 100 }), copy(2, { ...file('b.jpg'), size: 30 }, { ...file('b.xmp', 'sidecar'), size: 5 }), copy(3, { ...file('c.jpg'), size: 7 })] })

	it('sums the files of a copy, sidecars included', () => {
		expect(copyBytes(sized.copies[1]!)).toBe(35)
	})

	// spec: DUPLICATES-005.3
	it('sums every copy that is not kept, nothing while none is kept', () => {
		expect(removedBytes(sized, [0])).toBe(42)
		expect(removedBytes(sized, [0, 1, 2])).toBe(0)
		expect(removedBytes(sized, [])).toBeNull()
	})
})

describe('isSuggested', () => {
	// spec: DUPLICATES-005.3
	it('is the keeper of a clear group only', () => {
		expect([0, 1, 2].map((index) => isSuggested(THREE, index))).toEqual([false, true, false])
		expect(isSuggested(group('c', { keeper: 0, status: 'check' }), 0)).toBe(false)
		expect(isSuggested(OPEN, 0)).toBe(false)
	})
})
