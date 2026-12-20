// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LookalikeAnswer } from '../../../src/logic/lookalikes.ts'

import { describe, expect, it } from 'vitest'
import { isLookalikeAnswer } from '../../../src/logic/lookalikes.ts'
import { lookalikeChip } from '../../../src/loupe/lookalike-chip.ts'

const member = { lead: 1 }
function answer(copies: number, similar: number): LookalikeAnswer {
	return {
		copies: copies === 0 ? null : { copies: Array.from({ length: copies + 1 }, () => member) },
		similar: Array.from({ length: similar }, (_, at) => ({ fileId: at + 10 })),
	}
}

describe('lookalikeChip', () => {
	// spec: LOUPE-001.44
	it('shows no chip while the loupe is closed', () => {
		expect(lookalikeChip({ phase: 'idle' })).toBeNull()
	})

	// spec: LOUPE-001.44
	it('reserves the slot while the dwell runs and while it checks, each as its own state', () => {
		expect(lookalikeChip({ phase: 'waiting' })).toEqual({ kind: 'waiting' })
		expect(lookalikeChip({ phase: 'checking' })).toEqual({ kind: 'checking' })
	})

	// spec: LOUPE-001.44
	it('counts the copies besides the shown photo and the similar photos', () => {
		expect(lookalikeChip({ phase: 'ready', answer: answer(3, 6) })).toEqual({ kind: 'counts', copies: 3, similar: 6 })
		expect(lookalikeChip({ phase: 'ready', answer: answer(1, 0) })).toEqual({ kind: 'counts', copies: 1, similar: 0 })
		expect(lookalikeChip({ phase: 'ready', answer: answer(0, 6) })).toEqual({ kind: 'counts', copies: 0, similar: 6 })
	})

	// spec: LOUPE-001.44
	it('says none found for a group that holds only the shown photo and for no similar photo', () => {
		expect(lookalikeChip({ phase: 'ready', answer: answer(0, 0) })).toEqual({ kind: 'none' })
		expect(lookalikeChip({ phase: 'ready', answer: { copies: { copies: [member] }, similar: [] } })).toEqual({ kind: 'none' })
	})

	// spec: LOUPE-001.44
	it('shows a failed look-up as failed', () => {
		expect(lookalikeChip({ phase: 'failed' })).toEqual({ kind: 'failed' })
	})
})

describe('isLookalikeAnswer', () => {
	it('accepts the server\'s answer and a null group', () => {
		expect(isLookalikeAnswer(answer(2, 1))).toBe(true)
		expect(isLookalikeAnswer(answer(0, 0))).toBe(true)
	})

	it.each([
		['no object', null],
		['no similar list', { copies: null }],
		['similar that is no list', { copies: null, similar: 3 }],
		['a group without its copies', { copies: {}, similar: [] }],
		['a similar photo without its file id', { copies: null, similar: [{}] }],
	])('rejects %s', (_what, value) => {
		expect(isLookalikeAnswer(value)).toBe(false)
	})
})
