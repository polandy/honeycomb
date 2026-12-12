// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { rovingIndex } from '../../../src/logic/roving-keys.ts'

describe('rovingIndex', () => {
	// spec: IMMICH-007.1
	it('moves one chip with the arrow keys and stops at either end', () => {
		expect(rovingIndex('ArrowRight', 2, 5)).toBe(3)
		expect(rovingIndex('ArrowLeft', 2, 5)).toBe(1)
		expect(rovingIndex('ArrowRight', 4, 5)).toBe(4)
		expect(rovingIndex('ArrowLeft', 0, 5)).toBe(0)
	})

	// spec: IMMICH-007.1
	it('goes to the first chip with Home and the last with End', () => {
		expect(rovingIndex('Home', 3, 5)).toBe(0)
		expect(rovingIndex('End', 1, 5)).toBe(4)
	})

	it('leaves every other key alone, and a row without chips', () => {
		expect(rovingIndex('Enter', 1, 5)).toBeNull()
		expect(rovingIndex('ArrowDown', 1, 5)).toBeNull()
		expect(rovingIndex('End', 0, 0)).toBeNull()
	})
})
