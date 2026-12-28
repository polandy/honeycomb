// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { orientationFrom, turnParts } from '../../../src/edit/turn-parts.ts'

describe('the parts of an orientation', () => {
	// spec: EDIT-006.9
	it.each([
		[1, false, 0],
		[2, true, 0],
		[3, false, 2],
		[4, true, 2],
		[5, true, 3],
		[6, false, 1],
		[7, true, 1],
		[8, false, 3],
	])('%i is mirrored: %s, turned right by %i quarters, and back', (orientation, mirrored, quarters) => {
		expect(turnParts(orientation)).toEqual({ mirrored, quarters })
		expect(orientationFrom({ mirrored, quarters })).toBe(orientation)
	})

	it('reads what is no orientation as upright', () => {
		expect(turnParts(0)).toEqual({ mirrored: false, quarters: 0 })
	})
})
