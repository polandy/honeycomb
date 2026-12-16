// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { fileKeys } from '../../src/app/app-file-keys.ts'
import { PAIR } from './copy-fixtures.ts'

/** The keys over fakes for the three flows. */
function keysOf(originalsProtected: boolean, conflict: string | null = null) {
	const deleting = { review: vi.fn(), summariseShown: vi.fn() }
	const moving = { conflict: vi.fn(() => conflict), openShown: vi.fn() }
	const copying = { openShown: vi.fn() }
	const toast = vi.fn()
	const keys = fileKeys({ originalsProtected, deleting, moving, copying, selected: () => [PAIR], focused: () => 3, shown: () => PAIR, toast })
	return { keys, deleting, moving, copying, toast }
}

describe('fileKeys', () => {
	// spec: MOVE-006.26
	it('keeps only copy where the originals are protected', () => {
		const { keys, copying } = keysOf(true)

		expect(Object.keys(keys)).toEqual(['copy'])
		keys.copy?.()
		expect(copying.openShown).toHaveBeenCalledWith([PAIR], expect.any(Function), PAIR)
	})
	// spec: MOVE-006.26
	it('adds delete, move and review where they are allowed', () => {
		const { keys, moving, deleting } = keysOf(false)

		expect(Object.keys(keys).sort()).toEqual(['copy', 'delete', 'move', 'review-rejects'])
		keys.move?.()
		keys.delete?.()
		expect(moving.openShown).toHaveBeenCalledWith([PAIR], expect.any(Function))
		expect(deleting.summariseShown).toHaveBeenCalledWith([PAIR], expect.any(Function))
	})
	// spec: MOVE-006.26
	it('says why a delete waits for a move in flight, and opens no dialog', () => {
		const { keys, toast, deleting } = keysOf(false, 'A move is running')

		keys.delete?.()
		expect(toast).toHaveBeenCalledWith('A move is running')
		expect(deleting.summariseShown).not.toHaveBeenCalled()
	})
})
