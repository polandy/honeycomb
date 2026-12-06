// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { UNDECIDED } from '../../../src/logic/decision.ts'
import { isUnanswered, settledFlags, withHeldFlags } from '../../../src/logic/flag-settle.ts'
import { RequestTimeoutError } from '../../../src/logic/timed-request.ts'

const sent = (fileId: number, flag: 'picked' | 'rejected' | 'unflagged' = 'picked', keepRaw = false) => ({ fileId, flag, keepRaw })
const held = (fileId: number, flag: 'picked' | 'rejected' | 'unflagged', keepRaw = false) => ({ fileId, flag, keepRaw, updatedAt: 1 })

describe('settledFlags', () => {
	// spec: DECISIONS-001.44
	it('counts a row the server holds with the sent state as saved', () => {
		expect(settledFlags([sent(1), sent(2, 'unflagged', true)], [held(2, 'unflagged', true), held(1, 'picked')])).toEqual({ saved: [sent(1), sent(2, 'unflagged', true)], unsaved: [], held: new Map() })
	})

	// spec: DECISIONS-001.44
	it('counts a row without a server row as unsaved with no state held', () => {
		expect(settledFlags([sent(1), sent(2)], [held(2, 'picked')])).toEqual({ saved: [sent(2)], unsaved: [sent(1)], held: new Map() })
	})

	// spec: DECISIONS-001.44
	it('counts a row the server holds with another flag or Keep RAW as unsaved with the server\'s state', () => {
		expect(settledFlags([sent(1), sent(2, 'picked', true)], [held(1, 'rejected'), held(2, 'picked', false)])).toEqual({
			saved: [],
			unsaved: [sent(1), sent(2, 'picked', true)],
			held: new Map([[1, { flag: 'rejected', keepRaw: false }], [2, { flag: 'picked', keepRaw: false }]]),
		})
	})

	// spec: DECISIONS-001.44
	it('settles nothing for no rows', () => {
		expect(settledFlags([], [held(1, 'picked')])).toEqual({ saved: [], unsaved: [], held: new Map() })
	})
})

describe('withHeldFlags', () => {
	// spec: DECISIONS-001.44
	it('puts the server\'s state over the earlier decisions and keeps the rest', () => {
		const before = new Map([[1, { ...UNDECIDED, rating: 4 }], [2, { ...UNDECIDED, flag: 'picked' as const }]])

		expect(withHeldFlags(before, new Map([[1, { flag: 'rejected', keepRaw: true }], [2, null], [3, { flag: 'picked', keepRaw: false }]]))).toEqual(new Map([
			[1, { ...UNDECIDED, rating: 4, flag: 'rejected', keepRaw: true }],
			[2, { ...UNDECIDED, flag: 'picked' }],
			[3, { ...UNDECIDED, flag: 'picked' }],
		]))
		expect(before.get(1)?.flag).toBe('unflagged')
	})
})

describe('isUnanswered', () => {
	// spec: DECISIONS-001.44
	it.each([
		['a timeout', new RequestTimeoutError(30_000), true],
		['a network error without a response', { isAxiosError: true, response: undefined }, true],
		['an answer with a status', { isAxiosError: true, response: { status: 500 } }, false],
		['another error', new Error('500'), false],
		['no object', 'oops', false],
		['null', null, false],
	])('%s is %s', (_case, error, expected) => {
		expect(isUnanswered(error)).toBe(expected)
	})
})
