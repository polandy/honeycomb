// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ShareRect } from '../../../src/logic/compare-view.ts'

import { describe, expect, it } from 'vitest'
import { cropMap } from '../../../src/logic/compare-crop.ts'
import { writeOf } from '../edit/edit-fakes.ts'

const LEFT_HALF = { cx: -150, cy: 0, w: 300, h: 400, angle: 0 }
/** An edit of the fake 600 x 400 photo. */
const editOf = (crop: typeof LEFT_HALF | null, orientation = 1) => writeOf({ values: {}, grayscale: true, crop }, orientation)
const share = (x: number, y: number, width: number, height: number): ShareRect => ({ x, y, width, height })

function expectRect(actual: ShareRect, expected: ShareRect) {
	for (const key of ['x', 'y', 'width', 'height'] as const) {
		expect(actual[key], key).toBeCloseTo(expected[key])
	}
}

describe('where an edited photo\'s drawn picture lies on its preview', () => {
	// spec: EDIT-007.2
	it('takes a part of the drawn picture to the part of the preview the crop shows, and back', () => {
		const map = cropMap(editOf(LEFT_HALF), null)!

		expect(map.preview).toEqual({ width: 600, height: 400 })
		expectRect(map.toPreview(share(0, 0, 1, 1)), share(0, 0, 0.5, 1))
		expectRect(map.toFrame(share(0.1, 0.25, 0.1, 0.5)), share(0.2, 0.25, 0.2, 0.5))
	})

	// spec: EDIT-007.2
	it('turns both ways for a photo the sidecar turned', () => {
		const map = cropMap(editOf(null, 6), null)!

		expectRect(map.toFrame(share(0, 0, 0.1, 0.25)), share(0.75, 0, 0.25, 0.1))
		expectRect(map.toPreview(share(0.75, 0, 0.25, 0.1)), share(0, 0, 0.1, 0.25))
		expectRect(map.overlay.box, share(0, 0, 1, 1))
		expectRect(map.overlay.turned, share(-0.25, 1 / 6, 1.5, 2 / 3))
		expect(map.overlay.turnCss).toBe('matrix(0, 1, -1, 0, 0, 0)')
	})

	// spec: EDIT-007.2
	it('covers the whole shown region of a crop at an angle', () => {
		const map = cropMap(writeOf({ values: {}, grayscale: true, crop: { cx: 0, cy: 0, w: 200, h: 200, angle: 45 } }), null)!

		expect(map.preview).toEqual({ width: 600, height: 400 })
		expectRect(map.toPreview(share(0, 0, 1, 1)), share(0.5 - Math.SQRT2 / 6, 0.5 - Math.SQRT2 / 4, Math.SQRT2 / 3, Math.SQRT2 / 2))
	})

	// spec: EDIT-007.2
	it('is none for an edit that leaves the preview as it lies', () => {
		expect(cropMap(editOf(null), null)).toBeNull()
		expect(cropMap(editOf(null, 6), 6)).toBeNull()
	})
})
