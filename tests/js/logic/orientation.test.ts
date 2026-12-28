// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { displayTurn, flipOrientation, normalOrientation, orientationOf, rotateOrientation } from '../../../src/logic/orientation.ts'

describe('orientationOf', () => {
	// spec: LOUPE-004.1
	it.each([[1, 1], [8, 8], [null, 1], [0, 1], [9, 1], [2.5, 1], [-3, 1]])('reads %s as %s', (value, orientation) => {
		expect(orientationOf(value)).toBe(orientation)
	})
})

describe('rotateOrientation', () => {
	// spec: LOUPE-004.1
	it.each([
		[1, 'right', 6],
		[6, 'right', 3],
		[3, 'right', 8],
		[8, 'right', 1],
		[1, 'left', 8],
		[8, 'left', 3],
		[3, 'left', 6],
		[6, 'left', 1],
		[2, 'right', 7],
		[2, 'left', 5],
		[4, 'right', 5],
		[5, 'right', 2],
	] as const)('turns %s %s to %s', (from, direction, to) => {
		expect(rotateOrientation(from, direction)).toBe(to)
	})

	// spec: LOUPE-004.1
	it('is undone by the opposite turn and returns after four turns, for all eight orientations', () => {
		for (let orientation = 1; orientation <= 8; orientation++) {
			expect(rotateOrientation(rotateOrientation(orientation, 'right'), 'left')).toBe(orientation)
			let turned = orientation
			for (let turn = 0; turn < 4; turn++) {
				turned = rotateOrientation(turned, 'right')
			}
			expect(turned).toBe(orientation)
		}
	})
})

describe('flipOrientation', () => {
	// spec: EDIT-005.5
	it.each([[1, 2], [2, 1], [3, 4], [4, 3], [5, 6], [6, 5], [7, 8], [8, 7]])('mirrors what %s shows left to right as %s', (from, to) => {
		expect(flipOrientation(from)).toBe(to)
	})

	// spec: EDIT-005.5
	it('mirrors the shown picture, not the stored one, for a turned photo', () => {
		expect(displayTurn(flipOrientation(6), 6).css).toBe('matrix(-1, 0, 0, 1, 0, 0)')
	})
})

describe('displayTurn', () => {
	// spec: LOUPE-004.2
	it('is no turn while the stored orientation is the file own', () => {
		expect(displayTurn(6, 6)).toEqual({ css: '', swapsAxes: false })
		expect(displayTurn(1, 1)).toEqual({ css: '', swapsAxes: false })
	})

	// spec: LOUPE-004.2
	it.each([
		[6, 1, 'matrix(0, 1, -1, 0, 0, 0)', true],
		[8, 1, 'matrix(0, -1, 1, 0, 0, 0)', true],
		[3, 1, 'matrix(-1, 0, 0, -1, 0, 0)', false],
		[1, 6, 'matrix(0, -1, 1, 0, 0, 0)', true],
		[3, 6, 'matrix(0, 1, -1, 0, 0, 0)', true],
		[2, 1, 'matrix(-1, 0, 0, 1, 0, 0)', false],
	])('turns a file of orientation %s to %s as %s', (effective, file, css, swapsAxes) => {
		expect(displayTurn(effective, file)).toEqual({ css, swapsAxes })
	})

	// spec: LOUPE-004.2
	it('treats a file without an orientation as normal', () => {
		expect(displayTurn(6, null)).toEqual(displayTurn(6, normalOrientation()))
	})
})
