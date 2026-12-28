// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CropHandle } from '../../../../src/logic/edit/crop-keys.ts'

import { describe, expect, it } from 'vitest'
import { CROP_HANDLES, gripOf, handleMove } from '../../../../src/logic/edit/crop-keys.ts'

const LANDSCAPE = { width: 600, height: 400 }
const press = (key: string, shiftKey = false) => ({ key, shiftKey })

describe('the crop handles', () => {
	// spec: EDIT-005.8
	it('go clockwise from the top left', () => {
		expect(CROP_HANDLES.map((handle) => [handle, gripOf(handle)])).toEqual([
			['nw', { x: -1, y: -1 }],
			['n', { x: 0, y: -1 }],
			['ne', { x: 1, y: -1 }],
			['e', { x: 1, y: 0 }],
			['se', { x: 1, y: 1 }],
			['s', { x: 0, y: 1 }],
			['sw', { x: -1, y: 1 }],
			['w', { x: -1, y: 0 }],
		])
	})
})

describe('handleMove', () => {
	// spec: EDIT-005.8
	it.each([['ArrowLeft', -6, 0], ['ArrowRight', 6, 0], ['ArrowUp', 0, -6], ['ArrowDown', 0, 6]])('moves by 1 %% of the long edge for %s', (key, x, y) => {
		expect(handleMove(press(key), 'nw', null, LANDSCAPE)).toEqual({ x, y })
		expect(handleMove(press(key), 'nw', null, { width: 400, height: 600 })).toEqual({ x, y })
	})

	// spec: EDIT-005.8
	it('moves by 5 % with Shift', () => {
		expect(handleMove(press('ArrowDown', true), 's', null, LANDSCAPE)).toEqual({ x: 0, y: 30 })
	})

	it('leaves every other key alone', () => {
		expect(['Tab', 'Enter', 'a', 'Home'].map((key) => handleMove(press(key), 'nw', null, LANDSCAPE))).toEqual([null, null, null, null])
	})

	it.each([['nw', 'ArrowUp', -12], ['nw', 'ArrowDown', 12], ['ne', 'ArrowUp', 12], ['se', 'ArrowDown', 12], ['sw', 'ArrowDown', -12]] as const)('turns an upright key on the locked corner %s into the way sideways (%s)', (handle: CropHandle, key, x) => {
		expect(handleMove(press(key), handle, 2, LANDSCAPE)).toEqual({ x, y: 0 })
	})

	it('keeps an upright key on a locked edge', () => {
		expect(handleMove(press('ArrowUp'), 'n', 2, LANDSCAPE)).toEqual({ x: 0, y: -6 })
	})
})
