// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop, ParamSpec } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'

import { maxRect } from '../logic/edit/geometry.ts'

/** The aspect chips. */
export type AspectId = typeof ASPECTS[number]

/** The chips in their order. */
export const ASPECTS = ['free', 'original', '1:1', '4:3', '3:2', '16:9'] as const
/** The chip that locks nothing. */
export const FREE: AspectId = 'free'
/** The chip of the photo's own shape. */
export const ORIGINAL: AspectId = 'original'

/** The chips with a shape of their own, as width over height. */
const RATIOS: Readonly<Partial<Record<AspectId, number>>> = { '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9 }
/** How far, as a share, a frame's shape may be from a chip's and still be that shape. */
const SAME_SHAPE = 1e-3
/** How much of a pixel a side may lack of the whole photo. */
const WHOLE_SLACK = 0.5

/** The Straighten slider. */
export const STRAIGHTEN: ParamSpec = { id: 'straighten', crs: 'CropAngle', label: 'Straighten', min: -45, max: 45, step: 0.1, neutral: 0, digits: 1, signed: true }

/** The crop to keep: none for the whole photo at no angle. */
export function keptCrop(crop: Crop, size: Size): Crop | null {
	return crop.angle === 0 && crop.w > size.width - WHOLE_SLACK && crop.h > size.height - WHOLE_SLACK ? null : crop
}

/** The shape a chip gives the frame, lying or upright as the frame is now, a square one as the photo; null for *Free*. */
function shapeOf(id: AspectId, frame: Crop, size: Size): number | null {
	if (id === ORIGINAL) {
		return size.width / size.height
	}
	const ratio = RATIOS[id]
	if (ratio === undefined) {
		return null
	}
	const isUpright = frame.w === frame.h ? size.width < size.height : frame.w < frame.h
	return isUpright ? 1 / ratio : ratio
}

/** The largest frame in a chip's shape at the frame's angle; *Free* leaves the frame as it is. */
export function pickedCrop(id: AspectId, frame: Crop, size: Size): Crop {
	const shape = shapeOf(id, frame, size)
	return shape === null ? frame : maxRect(shape, frame.angle, size)
}

/** The largest frame in the frame's own shape, turned from lying to upright or back. */
export function swappedCrop(frame: Crop, size: Size): Crop {
	return maxRect(frame.h / frame.w, frame.angle, size)
}

/** The shape a chip holds the frame to, either way round; null for *Free*, and once an undo gave the frame another shape. */
export function lockedAspect(id: AspectId, frame: Crop, size: Size): number | null {
	const shape = id === ORIGINAL ? size.width / size.height : RATIOS[id]
	if (shape === undefined) {
		return null
	}
	return [shape, 1 / shape].find((each) => Math.abs(frame.w / frame.h / each - 1) < SAME_SHAPE) ?? null
}
