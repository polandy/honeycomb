// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { draggedCrop, MOVE } from '../../../src/edit/crop-drag.ts'
import { fit, flip, fullCrop, isValid, turn } from '../../../src/logic/edit/geometry.ts'
import { flipOrientation, rotateOrientation } from '../../../src/logic/orientation.ts'
import { reorientedCrop } from '../../../src/logic/xmp/edit-merge.ts'

const SIZE = { width: 600, height: 400 }
const crop = (cx: number, cy: number, w: number, h: number, angle = 0): Crop => ({ cx, cy, w, h, angle })
/** The sides of an upright frame: left, top, right, bottom. */
const sides = ({ cx, cy, w, h }: Crop) => [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]

describe('draggedCrop', () => {
	// spec: EDIT-005.1
	it('lets a free corner move its other side while one is at the edge of the photo', () => {
		const whole = fullCrop(SIZE)

		expect(sides(draggedCrop(whole, 'nw', { x: -50, y: 100 }, null, SIZE))).toEqual([-300, -100, 300, 200])
		expect(sides(draggedCrop(whole, 'nw', { x: 100, y: -50 }, null, SIZE))).toEqual([-200, -200, 300, 200])
		expect(sides(draggedCrop(whole, 'se', { x: 50, y: -100 }, null, SIZE))).toEqual([-300, -200, 300, 100])
	})

	// spec: EDIT-005.1
	it('stops a free corner in the corner of the photo, however far it is dragged', () => {
		expect(sides(draggedCrop(crop(0, 0, 200, 100), 'se', { x: 5000, y: 9000 }, null, SIZE))).toEqual([-100, -50, 300, 200])
	})

	// spec: EDIT-005.1
	it.each([-45, -7.3, 0, 12, 45])('keeps the frame on the photo at %s degrees and at least 48 pixels wide and high', (angle) => {
		const start = fit(crop(20, -10, 200, 120, angle), SIZE)
		for (const grab of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', MOVE] as const) {
			for (const x of [-900, -40, 0, 40, 900]) {
				for (const y of [-900, -40, 0, 40, 900]) {
					const dragged = draggedCrop(start, grab, { x, y }, null, SIZE)
					expect(isValid(dragged, SIZE), `${grab} by ${x}, ${y}`).toBe(true)
					expect(Math.min(dragged.w, dragged.h), `${grab} by ${x}, ${y}`).toBeGreaterThanOrEqual(48 - 1e-6)
				}
			}
		}
	})

	// spec: EDIT-005.3
	it('keeps a locked aspect on a corner and grows an edge evenly around the other axis', () => {
		const corner = draggedCrop(crop(0, 0, 200, 100), 'se', { x: 40, y: 500 }, 2, SIZE)
		expect(sides(corner)).toEqual([-100, -50, 140, 70])

		const edge = draggedCrop(crop(0, 0, 200, 100), 'e', { x: 40, y: 0 }, 2, SIZE)
		expect(sides(edge)).toEqual([-100, -60, 140, 60])
	})

	// spec: EDIT-005.2
	it('moves the frame and slides along the edge it reaches', () => {
		expect(sides(draggedCrop(crop(0, 0, 200, 100), MOVE, { x: 5000, y: 30 }, null, SIZE))).toEqual([100, -20, 300, 80])
	})
})

describe('reorientedCrop', () => {
	const TURNED = crop(40, -30, 200, 100, 7)

	// spec: EDIT-005.5
	it('follows the turns and the flip between any two of the eight orientations', () => {
		for (let from = 1; from <= 8; from++) {
			expect(reorientedCrop(TURNED, from, rotateOrientation(from, 'right'))).toEqual(turn(TURNED, 'right'))
			expect(reorientedCrop(TURNED, from, rotateOrientation(from, 'left'))).toEqual(turn(TURNED, 'left'))
			expect(reorientedCrop(TURNED, from, flipOrientation(from))).toEqual(flip(TURNED))
			for (let to = 1; to <= 8; to++) {
				expect(reorientedCrop(reorientedCrop(TURNED, from, to), to, from)).toEqual(TURNED)
			}
		}
	})

	it('keeps no crop as none', () => {
		expect(reorientedCrop(null, 1, 6)).toBeNull()
	})
})
