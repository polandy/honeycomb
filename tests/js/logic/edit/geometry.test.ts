// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import {
	dragHandle,
	fit,
	flip,
	fromFractions,
	fullCrop,
	isValid,
	maxRect,
	orientedSize,
	toFractions,
	turn,
	viewTransform,
} from '../../../../src/logic/edit/geometry.ts'

const LANDSCAPE = { width: 600, height: 400 }
const SQUARE = { width: 100, height: 100 }
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'move'] as const
const SIZES = [LANDSCAPE, { width: 400, height: 600 }, SQUARE, { width: 1, height: 1 }, { width: 0, height: 0 }, { width: 600, height: 0 }]
const ANGLES = [-45, -30, -10.5, 0, 0.1, 7.3, 45, 90]
const RECTS = [
	{ cx: 0, cy: 0, w: 600, h: 400 },
	{ cx: 0, cy: 0, w: 50, h: 50 },
	{ cx: 290, cy: -190, w: 200, h: 100 },
	{ cx: -1000, cy: 1000, w: 10, h: 900 },
	{ cx: 5, cy: 5, w: 1, h: 1 },
	{ cx: 3, cy: 3, w: 0, h: 0 },
]

function crop(cx: number, cy: number, w: number, h: number, angle = 0): Crop {
	return { cx, cy, w, h, angle }
}

function expectCrop(actual: Crop, expected: Crop): void {
	for (const key of ['cx', 'cy', 'w', 'h', 'angle'] as const) {
		expect(actual[key], key).toBeCloseTo(expected[key], 6)
	}
}

describe('oriented size and full crop', () => {
	it('swaps width and height for the quarter-turn orientations only', () => {
		for (const orientation of [1, 2, 3, 4]) {
			expect(orientedSize(LANDSCAPE, orientation)).toEqual(LANDSCAPE)
		}
		for (const orientation of [5, 6, 7, 8]) {
			expect(orientedSize(LANDSCAPE, orientation)).toEqual({ width: 400, height: 600 })
		}
	})

	it('covers the whole photo at no angle', () => {
		expect(fullCrop(LANDSCAPE)).toEqual(crop(0, 0, 600, 400))
	})
})

describe('the validity rule', () => {
	it('accepts the whole photo at 0 degrees and nothing that reaches beyond it', () => {
		expect(isValid(fullCrop(LANDSCAPE), LANDSCAPE)).toBe(true)
		expect(isValid(crop(0, 0, 601, 400), LANDSCAPE)).toBe(false)
		expect(isValid(crop(0, 0, 600, 401), LANDSCAPE)).toBe(false)
		expect(isValid(crop(1, 0, 600, 400), LANDSCAPE)).toBe(false)
		expect(isValid(crop(0, -1, 600, 400), LANDSCAPE)).toBe(false)
		expect(isValid(crop(100, -50, 400, 300), LANDSCAPE)).toBe(true)
	})

	it.each([45, -45])('limits a square in a square to the side divided by the root of 2 at %s degrees', (angle) => {
		const side = 100 / Math.SQRT2
		expect(isValid(crop(0, 0, side, side, angle), SQUARE)).toBe(true)
		expect(isValid(crop(0, 0, side + 0.01, side + 0.01, angle), SQUARE)).toBe(false)
		expect(isValid(crop(0.01, 0, side, side, angle), SQUARE)).toBe(false)
	})

	it('swaps the extents at a quarter turn', () => {
		expect(isValid(crop(0, 0, 400, 600, 90), LANDSCAPE)).toBe(true)
		expect(isValid(crop(0, 0, 600, 400, 90), LANDSCAPE)).toBe(false)
	})
})

describe('fit', () => {
	it('keeps a valid crop as it is', () => {
		expect(fit(crop(100, -50, 400, 300), LANDSCAPE)).toEqual(crop(100, -50, 400, 300))
	})

	it('moves a crop that sticks out back onto the photo', () => {
		expect(fit(crop(250, -180, 200, 100), LANDSCAPE)).toEqual(crop(200, -150, 200, 100))
	})

	it('shrinks just enough and keeps the shape when straightened', () => {
		const fitted = fit(crop(0, 0, 100, 100, 45), SQUARE)
		expectCrop(fitted, crop(0, 0, 100 / Math.SQRT2, 100 / Math.SQRT2, 45))
	})

	it('keeps the aspect and returns a valid crop over a grid of sizes, angles and rectangles', () => {
		for (const size of SIZES) {
			for (const angle of ANGLES) {
				for (const rect of RECTS) {
					const fitted = fit({ ...rect, angle }, size)
					const at = JSON.stringify({ size, angle, rect, fitted })
					expect(isValid(fitted, size), at).toBe(true)
					expect(fitted.w * rect.h, at).toBeCloseTo(fitted.h * rect.w, 6)
					expect(fitted.angle, at).toBe(angle)
				}
			}
		}
	})
})

describe('maxRect', () => {
	it('is the largest centred frame of an aspect at no angle', () => {
		expectCrop(maxRect(1, 0, LANDSCAPE), crop(0, 0, 400, 400))
		expectCrop(maxRect(16 / 9, 0, LANDSCAPE), crop(0, 0, 600, 337.5))
		expectCrop(maxRect(2 / 3, 0, LANDSCAPE), crop(0, 0, 800 / 3, 400))
	})

	it('stays valid and cannot grow, at every angle', () => {
		for (const angle of ANGLES) {
			for (const aspect of [1, 1.5, 2 / 3, 16 / 9]) {
				const frame = maxRect(aspect, angle, LANDSCAPE)
				const at = `${aspect} at ${angle}`
				expect(isValid(frame, LANDSCAPE), at).toBe(true)
				expect(frame.w / frame.h, at).toBeCloseTo(aspect, 9)
				expect(isValid({ ...frame, w: frame.w * 1.001, h: frame.h * 1.001 }, LANDSCAPE), at).toBe(false)
			}
		}
	})

	it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('is empty for the aspect %s', (aspect) => {
		expect(maxRect(aspect, 10, LANDSCAPE)).toEqual(crop(0, 0, 0, 0, 10))
	})

	it('is empty on a photo without pixels', () => {
		expect(maxRect(1.5, 0, { width: 0, height: 0 })).toEqual(crop(0, 0, 0, 0))
	})
})

describe('dragHandle', () => {
	const start = crop(0, 0, 200, 100)

	it('moves only the dragged sides', () => {
		expectCrop(dragHandle(start, 'e', 40, 25, null, LANDSCAPE), crop(20, 0, 240, 100))
		expectCrop(dragHandle(start, 'w', 40, 25, null, LANDSCAPE), crop(20, 0, 160, 100))
		expectCrop(dragHandle(start, 'n', 40, 25, null, LANDSCAPE), crop(0, 12.5, 200, 75))
		expectCrop(dragHandle(start, 's', 40, 25, null, LANDSCAPE), crop(0, 12.5, 200, 125))
		expectCrop(dragHandle(start, 'nw', -40, -20, null, LANDSCAPE), crop(-20, -10, 240, 120))
		expectCrop(dragHandle(start, 'se', 40, 20, null, LANDSCAPE), crop(20, 10, 240, 120))
	})

	it('stops at the photo edge when a handle is dragged far outside', () => {
		expectCrop(dragHandle(start, 'e', 5000, 0, null, LANDSCAPE), crop(100, 0, 400, 100))
		expectCrop(dragHandle(start, 'n', 0, -5000, null, LANDSCAPE), crop(0, -75, 200, 250))
		expectCrop(dragHandle(start, 'sw', -5000, 0, null, LANDSCAPE), crop(-100, 0, 400, 100))
	})

	it.each(HANDLES)('stays valid when %s is dragged far out in any direction, straightened too', (handle) => {
		for (const angle of [-45, -10.5, 0, 45]) {
			const from = fit(crop(20, -10, 200, 100, angle), LANDSCAPE)
			for (const [dx, dy] of [[5000, 5000], [-5000, -5000], [5000, -5000], [-5000, 5000]] as const) {
				for (const aspect of [null, 2]) {
					const dragged = dragHandle(from, handle, dx, dy, aspect, LANDSCAPE)
					expect(isValid(dragged, LANDSCAPE), `${angle} ${dx} ${dy} ${aspect}`).toBe(true)
					expect(Math.min(dragged.w, dragged.h)).toBeGreaterThanOrEqual(48 - 1e-6)
				}
			}
		}
	})

	it('never makes the frame smaller than 48 pixels', () => {
		expectCrop(dragHandle(start, 'e', -5000, 0, null, LANDSCAPE), crop(-76, 0, 48, 100))
		expectCrop(dragHandle(start, 'w', 5000, 0, null, LANDSCAPE), crop(76, 0, 48, 100))
		expectCrop(dragHandle(start, 's', 0, -5000, null, LANDSCAPE), crop(0, -26, 200, 48))
		expectCrop(dragHandle(start, 'n', 0, 5000, null, LANDSCAPE), crop(0, 26, 200, 48))
	})

	it('keeps a locked aspect, the minimum on the shorter side', () => {
		expectCrop(dragHandle(start, 'se', 40, 999, 2, LANDSCAPE), crop(20, 10, 240, 120))
		expectCrop(dragHandle(start, 'nw', -40, 999, 2, LANDSCAPE), crop(-20, -10, 240, 120))
		expectCrop(dragHandle(start, 'e', 40, 0, 2, LANDSCAPE), crop(20, 0, 240, 120))
		expectCrop(dragHandle(start, 's', 0, 20, 2, LANDSCAPE), crop(0, 10, 240, 120))
		expectCrop(dragHandle(start, 'se', -5000, 0, 2, LANDSCAPE), crop(-52, -26, 96, 48))
		expectCrop(dragHandle(start, 'n', 0, 5000, 2, LANDSCAPE), crop(0, 26, 96, 48))
		expectCrop(dragHandle(crop(0, 0, 100, 200), 'e', -5000, 0, 0.5, LANDSCAPE), crop(-26, 0, 48, 96))
	})

	it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('drags like a free frame for the aspect %s', (aspect) => {
		for (const handle of HANDLES) {
			const free = dragHandle(start, handle, 40, 20, null, LANDSCAPE)
			expect(dragHandle(start, handle, 40, 20, aspect, LANDSCAPE), handle).toEqual(free)
		}
	})

	it('moves the frame and slides along the edge', () => {
		expectCrop(dragHandle(start, 'move', 50, -30, null, LANDSCAPE), crop(50, -30, 200, 100))
		expectCrop(dragHandle(start, 'move', 5000, 30, null, LANDSCAPE), crop(200, 30, 200, 100))
	})

	it('reads the pointer in screen coordinates on a turned photo', () => {
		const turned = crop(0, 0, 100, 50, 90)
		expectCrop(dragHandle(turned, 'move', 10, 0, null, LANDSCAPE), crop(0, 10, 100, 50, 90))
		expectCrop(dragHandle(turned, 'e', 20, 0, null, LANDSCAPE), crop(0, 10, 120, 50, 90))
	})

	it('starts from the fitted crop and does not grow past a photo without room', () => {
		expectCrop(dragHandle(crop(500, 0, 100, 100), 'move', 0, 0, null, LANDSCAPE), crop(250, 0, 100, 100))
		expectCrop(dragHandle(fullCrop({ width: 1, height: 1 }), 'e', 10, 0, null, { width: 1, height: 1 }), crop(0, 0, 1, 1))
		expectCrop(dragHandle(crop(0, 0, 0, 0), 'se', 10, 10, 1, { width: 0, height: 0 }), crop(0, 0, 0, 0))
	})
})

describe('turn and flip', () => {
	const start = crop(30, -20, 200, 100, 5)

	it('turns the crop with the picture a quarter either way', () => {
		expect(turn(start, 'right')).toEqual(crop(20, 30, 100, 200, 5))
		expect(turn(start, 'left')).toEqual(crop(-20, -30, 100, 200, 5))
	})

	it.each(['left', 'right'] as const)('returns to the start after four turns to the %s', (direction) => {
		expect(turn(turn(turn(turn(start, direction), direction), direction), direction)).toEqual(start)
	})

	it('mirrors the centre and the angle, and twice is the start', () => {
		expect(flip(start)).toEqual(crop(-30, -20, 200, 100, -5))
		expect(flip(flip(start))).toEqual(start)
		expect(flip(fullCrop(LANDSCAPE))).toEqual(fullCrop(LANDSCAPE))
	})

	it('keeps a valid crop valid', () => {
		const frame = maxRect(1.5, 20, LANDSCAPE)
		expect(isValid(turn(frame, 'right'), { width: 400, height: 600 })).toBe(true)
		expect(isValid(flip(frame), LANDSCAPE)).toBe(true)
	})
})

describe('viewTransform', () => {
	it('shows the crop itself outside the crop tool, its centre in screen coordinates', () => {
		const view = viewTransform(crop(30, 0, 200, 100, 90), LANDSCAPE, false)
		expect(view.centre.x).toBeCloseTo(0, 6)
		expect(view.centre.y).toBeCloseTo(-30, 6)
		expect(view.size).toEqual({ width: 200, height: 100 })
		expect(view.cropCentre).toEqual(view.centre)
	})

	it('shows the whole turned photo in the crop tool', () => {
		const view = viewTransform(crop(30, 0, 200, 100, 90), LANDSCAPE, true)
		expect(view.centre).toEqual({ x: 0, y: 0 })
		expect(view.size.width).toBeCloseTo(400, 6)
		expect(view.size.height).toBeCloseTo(600, 6)
		expect(view.cropCentre.y).toBeCloseTo(-30, 6)
	})
})

describe('fractions', () => {
	it('writes the full photo as 0 to 1', () => {
		expect(toFractions(fullCrop(LANDSCAPE), LANDSCAPE)).toEqual({ left: 0, top: 0, right: 1, bottom: 1, angle: 0 })
	})

	it('writes the two opposite corners of the turned frame', () => {
		const fractions = toFractions(crop(0, 0, 200, 100, 90), LANDSCAPE)
		expect(fractions.left).toBeCloseTo(0.5 + 50 / 600, 9)
		expect(fractions.top).toBeCloseTo(0.25, 9)
		expect(fractions.right).toBeCloseTo(0.5 - 50 / 600, 9)
		expect(fractions.bottom).toBeCloseTo(0.75, 9)
		expect(fractions.angle).toBe(90)
	})

	it('round-trips over the grid of angles', () => {
		for (const angle of ANGLES) {
			const frame = fit(crop(40, -30, 300, 200, angle), LANDSCAPE)
			expectCrop(fromFractions(toFractions(frame, LANDSCAPE), LANDSCAPE), frame)
		}
	})

	it('gives an empty frame for corners in the wrong order', () => {
		expectCrop(fromFractions({ left: 1, top: 1, right: 0, bottom: 0, angle: 0 }, LANDSCAPE), crop(0, 0, 0, 0))
	})

	it.each([{ width: 0, height: 0 }, { width: 1, height: 1 }])('stays finite on a photo of %o', (size) => {
		const fractions = toFractions(fullCrop(size), size)
		expect(Object.values(fractions).every(Number.isFinite)).toBe(true)
		expectCrop(fromFractions(fractions, size), fullCrop(size))
	})
})
