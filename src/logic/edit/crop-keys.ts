// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point, Size } from '../loupe-zoom.ts'
import type { dragHandle } from './geometry.ts'

/** What a drag takes hold of: one of the eight handles, or the frame as a whole. */
export type CropGrab = Parameters<typeof dragHandle>[1]

/** One of the eight handles. */
export type CropHandle = Exclude<CropGrab, 'move'>

/** The handles clockwise from the top left, the order of the Tab key. */
export const CROP_HANDLES: readonly CropHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const ARROWS: Readonly<Record<string, Point>> = {
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 },
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
}
/** The share of the photo's long edge a key moves a handle by, and with Shift. */
const STEP = 0.01
const LARGE_STEP = 0.05

/** The side a handle moves along each axis: -1 left or top, 1 right or bottom, 0 none. */
export function gripOf(handle: CropHandle): Point {
	return {
		x: handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0,
		y: handle.startsWith('n') ? -1 : handle.startsWith('s') ? 1 : 0,
	}
}

/** How far a key moves a focused handle on the screen, in pixels of the photo; null for a key that moves none. */
export function handleMove({ key, shiftKey }: { readonly key: string, readonly shiftKey: boolean }, handle: CropHandle, aspect: number | null, size: Size): Point | null {
	const arrow = ARROWS[key]
	if (arrow === undefined) {
		return null
	}
	const step = Math.max(size.width, size.height) * (shiftKey ? LARGE_STEP : STEP)
	const grip = gripOf(handle)
	if (aspect !== null && arrow.y !== 0 && grip.x !== 0 && grip.y !== 0) {
		// A corner of a locked frame follows the pointer sideways only.
		return { x: arrow.y * grip.y * grip.x * step * aspect, y: 0 }
	}
	return { x: arrow.x * step + 0, y: arrow.y * step + 0 }
}
