// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { countsIn } from '../smoke/numbers.ts'

describe('countsIn', () => {
	it.each([
		['20,000 photos in 3 folders', [20000, 3]],
		["20'000 photos in 1 folder", [20000, 1]],
		['20’000 photos in 12 folders', [20000, 12]],
		['1 234 photos in 2.345 folders', [1234, 2345]],
		['no numbers here', []],
	])('%s', (text, expected) => {
		expect(countsIn(text)).toEqual(expected)
	})
})
