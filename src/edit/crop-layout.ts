// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CropHandle } from '../logic/edit/crop-keys.ts'
import type { Crop } from '../logic/edit/schema.ts'
import type { Point, Size } from '../logic/loupe-zoom.ts'

import { gripOf } from '../logic/edit/crop-keys.ts'
import { viewTransform } from '../logic/edit/geometry.ts'

/** Where the photo stands on the stage, in CSS pixels: its middle from the stage's middle, and its pixels per photo pixel. */
export interface CropView {
	readonly stage: Size
	readonly centre: Point
	readonly scale: number
}

/** A rectangle on the stage, in CSS pixels from its top left. */
export interface StageBox {
	readonly left: number
	readonly top: number
	readonly width: number
	readonly height: number
}

/** The side of a handle's target, at least a finger on every device. */
const HANDLE = 44
/** How far a handle's target reaches out of the frame. */
const REACH = 12
/** The strip along the left and right screen edge where the browser takes a swipe. */
const EDGE_SWIPE = 16
/** The room between the photo and the stage's edge, in which the handles stay clear of that strip. */
export const CROP_ROOM = EDGE_SWIPE + REACH
/** Three handles in a row, the least the targets of a small frame take. */
const LEAST = 3 * HANDLE

/** The frame on the stage. */
export function frameBox(crop: Crop, size: Size, { stage, centre, scale }: CropView): StageBox {
	const { cropCentre } = viewTransform(crop, size, true)
	const [width, height] = [crop.w * scale, crop.h * scale]
	return {
		left: stage.width / 2 + centre.x + cropCentre.x * scale - width / 2,
		top: stage.height / 2 + centre.y + cropCentre.y * scale - height / 2,
		width,
		height,
	}
}

/** One axis of the targets around a frame: wider than a small frame, and then moved back onto the stage as far as it still holds the frame. */
function around(start: number, length: number, stage: number, margin: number): { readonly start: number, readonly length: number } {
	const spare = Math.max(0, (LEAST - length) / 2 - REACH)
	const from = start - REACH - spare
	const whole = length + 2 * (REACH + spare)
	const back = Math.max(margin - from, Math.min(0, stage - margin - from - whole))
	return { start: from + Math.min(spare, Math.max(-spare, back)), length: whole }
}

/** The area that takes the drags of a frame: the handles along its border, the move inside. */
export function grabBox(frame: StageBox, stage: Size): StageBox {
	const across = around(frame.left, frame.width, stage.width, EDGE_SWIPE)
	const down = around(frame.top, frame.height, stage.height, 0)
	return { left: across.start, top: down.start, width: across.length, height: down.length }
}

/** The target of a handle inside that area: a corner is a square, an edge spans the way between two corners. */
export function handleBox(handle: CropHandle, area: StageBox): StageBox {
	const grip = gripOf(handle)
	const place = (side: number, start: number, length: number) => (side < 0 ? start : side > 0 ? start + length - HANDLE : start + HANDLE)
	return {
		left: place(grip.x, area.left, area.width),
		top: place(grip.y, area.top, area.height),
		width: grip.x === 0 ? area.width - 2 * HANDLE : HANDLE,
		height: grip.y === 0 ? area.height - 2 * HANDLE : HANDLE,
	}
}
