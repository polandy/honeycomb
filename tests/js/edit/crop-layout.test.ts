// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { CROP_ROOM, frameBox, grabBox, handleBox } from '../../../src/edit/crop-layout.ts'
import { CROP_HANDLES } from '../../../src/logic/edit/crop-keys.ts'

const SIZE = { width: 600, height: 400 }
const STAGE = { width: 360, height: 500 }
const crop = (cx: number, cy: number, w: number, h: number, angle = 0): Crop => ({ cx, cy, w, h, angle })
/** The view of the whole photo fitted between the handles' room. */
const VIEW = { stage: STAGE, centre: { x: 0, y: 0 }, scale: (STAGE.width - 2 * CROP_ROOM) / SIZE.width }

/** Whether two boxes share an area. */
function overlap(a: ReturnType<typeof handleBox>, b: ReturnType<typeof handleBox>): boolean {
	return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height
}

describe('frameBox', () => {
	it('places the frame where the photo stands on the stage', () => {
		expect(frameBox(crop(100, -50, 200, 100), SIZE, { stage: STAGE, centre: { x: 10, y: 20 }, scale: 0.5 })).toEqual({ left: 190, top: 220, width: 100, height: 50 })
	})

	it('turns the place of the frame with a straightened photo, not the frame', () => {
		const box = frameBox(crop(100, 0, 40, 20, 45), SIZE, { stage: STAGE, centre: { x: 0, y: 0 }, scale: 1 })

		expect([box.width, box.height]).toEqual([40, 20])
		expect(box.left).toBeCloseTo(180 + 100 * Math.SQRT1_2 - 20)
		expect(box.top).toBeCloseTo(250 - 100 * Math.SQRT1_2 - 10)
	})
})

describe('the targets of the handles', () => {
	const cases = [
		['the whole photo', crop(0, 0, 600, 400)],
		['the smallest frame in the middle', crop(0, 0, 48, 48)],
		['the smallest frame at the left edge', crop(-276, 0, 48, 48)],
		['the smallest frame at the right edge', crop(276, 176, 48, 48)],
	] as const

	// spec: EDIT-005.8
	it.each(cases)('are 44 px, apart from each other and 16 px clear of the screen edge for %s', (_name, frame) => {
		const box = frameBox(frame, SIZE, VIEW)
		const area = grabBox(box, STAGE)
		const targets = CROP_HANDLES.map((handle) => handleBox(handle, area))

		for (const target of targets) {
			expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44)
			expect(target.left).toBeGreaterThanOrEqual(16 - 1e-9)
			expect(target.left + target.width).toBeLessThanOrEqual(STAGE.width - 16 + 1e-9)
		}
		targets.forEach((target, at) => targets.slice(at + 1).forEach((other) => expect(overlap(target, other)).toBe(false)))
		// What is left inside moves the frame.
		expect(area.width - 88).toBeGreaterThanOrEqual(44)
		expect(area.height - 88).toBeGreaterThanOrEqual(44)
		expect(area.left).toBeLessThanOrEqual(box.left)
		expect(area.left + area.width).toBeGreaterThanOrEqual(box.left + box.width)
	})

	it('stay around the frame of a zoomed photo, also off the stage', () => {
		const frame = { left: -200, top: 100, width: 900, height: 300 }

		expect(grabBox(frame, STAGE)).toEqual({ left: -212, top: 88, width: 924, height: 324 })
	})
})
