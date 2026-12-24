// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CropGrab } from '../logic/edit/crop-keys.ts'
import type { Crop } from '../logic/edit/schema.ts'
import type { Point, Size } from '../logic/loupe-zoom.ts'

import { gripOf } from '../logic/edit/crop-keys.ts'
import { dragHandle } from '../logic/edit/geometry.ts'

/** The frame itself, taken inside. */
export const MOVE = 'move'

/** The frame after what was grabbed went `by` on the screen; a free corner moves its two sides one after the other, so a side at the photo's edge never holds the other one. */
export function draggedCrop(crop: Crop, grab: CropGrab, by: Point, aspect: number | null, size: Size): Crop {
	const drag = (from: Crop, dx: number, dy: number) => dragHandle(from, grab, dx, dy, aspect, size)
	if (grab === MOVE || aspect !== null) {
		return drag(crop, by.x, by.y)
	}
	// The side that goes inward comes first and makes room for the other.
	return by.x * gripOf(grab).x < 0
		? drag(drag(crop, by.x, 0), 0, by.y)
		: drag(drag(crop, 0, by.y), by.x, 0)
}
