// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { closesOnScroll, closesOnSwipe } from '../../../src/logic/filter-sheet.ts'

describe('closesOnScroll', () => {
	// spec: IMMICH-007.5
	it('closes once the grid scrolled 24 px either way from where the sheet opened', () => {
		expect(closesOnScroll(100, 123)).toBe(false)
		expect(closesOnScroll(100, 124)).toBe(true)
		expect(closesOnScroll(100, 77)).toBe(false)
		expect(closesOnScroll(100, 76)).toBe(true)
	})
})

describe('closesOnSwipe', () => {
	// spec: IMMICH-007.5
	it('closes on a swipe down of 40 px, not on a shorter one or a swipe up', () => {
		expect(closesOnSwipe(500, 539)).toBe(false)
		expect(closesOnSwipe(500, 540)).toBe(true)
		expect(closesOnSwipe(500, 300)).toBe(false)
	})
})
