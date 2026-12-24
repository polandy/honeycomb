// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point, Size } from '../loupe-zoom.ts'
import type { TurnDirection } from '../orientation.ts'
import type { Crop } from './schema.ts'

import { displayTurn } from '../orientation.ts'

// Lengths are pixels of the oriented photo, the origin is its centre, y points down, angles are degrees.

/** The eight handles of the frame, and dragging inside it. */
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move'

/** A crop as two opposite corners of the turned frame, as fractions of the oriented photo. */
interface Fractions {
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly angle: number
}

/** What the screen shows, in screen-aligned coordinates: the shown area and where the frame sits. */
interface View {
	readonly centre: Point
	readonly size: Size
	readonly cropCentre: Point
}

/** A frame as its sides on the screen. */
interface Box {
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

/** Which side a handle moves along each axis: -1 left or top, 1 right or bottom, 0 none; both 0 moves the frame. */
const GRIPS: Readonly<Record<Handle, Point>> = {
	nw: { x: -1, y: -1 },
	n: { x: 0, y: -1 },
	ne: { x: 1, y: -1 },
	e: { x: 1, y: 0 },
	se: { x: 1, y: 1 },
	s: { x: 0, y: 1 },
	sw: { x: -1, y: 1 },
	w: { x: -1, y: 0 },
	move: { x: 0, y: 0 },
}

/** The sense of a quarter turn: clockwise is 1. */
const SENSE: Readonly<Record<TurnDirection, number>> = { right: 1, left: -1 }

const MIN_SIDE = 48
const RADIANS = Math.PI / 180
const EPSILON = 1e-6

/** The stored photo's size as its EXIF orientation shows it. */
export function orientedSize(size: Size, orientation: number): Size {
	return displayTurn(orientation, null).swapsAxes ? { width: size.height, height: size.width } : size
}

/** The crop that keeps the whole photo. */
export function fullCrop(size: Size): Crop {
	return { cx: 0, cy: 0, w: size.width, h: size.height, angle: 0 }
}

/** Whether all four corners of the frame lie on the photo. */
export function isValid(crop: Crop, size: Size): boolean {
	const half = extent(crop.w, crop.h, crop.angle)
	return Math.abs(crop.cx) + half.x <= size.width / 2 + EPSILON && Math.abs(crop.cy) + half.y <= size.height / 2 + EPSILON
}

/** Shrinks the frame, keeping its shape, and moves it until it lies on the photo. */
export function fit(crop: Crop, size: Size): Crop {
	const half = extent(crop.w, crop.h, crop.angle)
	const scale = Math.min(1, room(size.width, half.x), room(size.height, half.y))
	const w = crop.w * scale
	const h = crop.h * scale
	const shrunk = extent(w, h, crop.angle)
	return {
		cx: within(crop.cx, size.width / 2 - shrunk.x),
		cy: within(crop.cy, size.height / 2 - shrunk.y),
		w,
		h,
		angle: crop.angle,
	}
}

/** The largest centred frame of one aspect (width over height) at one angle; empty for no aspect. */
export function maxRect(aspect: number, angle: number, size: Size): Crop {
	if (!isAspect(aspect)) {
		return { cx: 0, cy: 0, w: 0, h: 0, angle }
	}
	const unit = extent(aspect, 1, angle)
	const h = Math.min(size.width / 2 / unit.x, size.height / 2 / unit.y)
	return { cx: 0, cy: 0, w: h * aspect, h, angle }
}

/** The frame after a handle went `dx`, `dy` on the screen since `crop`; it stops at the photo's edge. */
export function dragHandle(crop: Crop, handle: Handle, dx: number, dy: number, aspect: number | null, size: Size): Crop {
	const start = fit(crop, size)
	const grip = GRIPS[handle]
	if (grip.x === 0 && grip.y === 0) {
		const step = toPhoto({ x: dx, y: dy }, start.angle)
		return fit({ ...start, cx: start.cx + step.x, cy: start.cy + step.y }, size)
	}
	const centre = toScreen({ x: start.cx, y: start.cy }, start.angle)
	const box = {
		left: centre.x - start.w / 2,
		top: centre.y - start.h / 2,
		right: centre.x + start.w / 2,
		bottom: centre.y + start.h / 2,
	}
	const sides = dragSides(box, grip, { x: dx, y: dy }, aspect !== null && isAspect(aspect) ? aspect : null)
	const middle = toPhoto({ x: (sides.left + sides.right) / 2, y: (sides.top + sides.bottom) / 2 }, start.angle)
	const target = { cx: middle.x, cy: middle.y, w: sides.right - sides.left, h: sides.bottom - sides.top, angle: start.angle }
	return between(start, target, reach(start, target, size))
}

/** The crop after a quarter turn of the picture; it turns with it. */
export function turn(crop: Crop, direction: TurnDirection): Crop {
	const sense = SENSE[direction]
	return { cx: 0 - sense * crop.cy, cy: 0 + sense * crop.cx, w: crop.h, h: crop.w, angle: crop.angle }
}

/** The crop after mirroring what is shown left to right. */
export function flip(crop: Crop): Crop {
	return { ...crop, cx: 0 - crop.cx, angle: 0 - crop.angle }
}

/** What the screen shows: the crop itself, or in the crop tool the whole turned photo. */
export function viewTransform(crop: Crop, size: Size, cropTool: boolean): View {
	const cropCentre = toScreen({ x: crop.cx, y: crop.cy }, crop.angle)
	if (!cropTool) {
		return { centre: cropCentre, size: { width: crop.w, height: crop.h }, cropCentre }
	}
	const half = extent(size.width, size.height, crop.angle)
	return { centre: { x: 0, y: 0 }, size: { width: half.x * 2, height: half.y * 2 }, cropCentre }
}

/** The crop as the two opposite corners of the turned frame. */
export function toFractions(crop: Crop, size: Size): Fractions {
	const corner = toPhoto({ x: crop.w / 2, y: crop.h / 2 }, crop.angle)
	return {
		left: fraction(crop.cx - corner.x, size.width),
		top: fraction(crop.cy - corner.y, size.height),
		right: fraction(crop.cx + corner.x, size.width),
		bottom: fraction(crop.cy + corner.y, size.height),
		angle: crop.angle,
	}
}

/** The crop two opposite corners describe; corners in the wrong order give an empty side. */
export function fromFractions(fractions: Fractions, size: Size): Crop {
	const { left, top, right, bottom, angle } = fractions
	const sides = toScreen({ x: (right - left) * size.width, y: (bottom - top) * size.height }, angle)
	return {
		cx: ((left + right) / 2 - 0.5) * size.width,
		cy: ((top + bottom) / 2 - 0.5) * size.height,
		w: Math.max(0, sides.x),
		h: Math.max(0, sides.y),
		angle,
	}
}

/** Whether a width over height can shape a frame. */
function isAspect(aspect: number): boolean {
	return aspect > 0 && Number.isFinite(aspect)
}

/** Half the width and height the turned frame covers along the photo's axes. */
function extent(w: number, h: number, angle: number): Point {
	const cos = Math.abs(Math.cos(angle * RADIANS))
	const sin = Math.abs(Math.sin(angle * RADIANS))
	return { x: (w * cos + h * sin) / 2, y: (w * sin + h * cos) / 2 }
}

/** By how much a frame of this half extent may be scaled along one side of the photo. */
function room(side: number, half: number): number {
	return half > 0 ? side / 2 / half : 1
}

/** A centre coordinate kept within its free room on either side. */
function within(value: number, free: number): number {
	const limit = Math.max(0, free)
	return Math.min(limit, Math.max(-limit, value)) + 0
}

/** Photo coordinates to screen-aligned ones. */
export function toScreen(point: Point, angle: number): Point {
	const cos = Math.cos(angle * RADIANS)
	const sin = Math.sin(angle * RADIANS)
	return { x: cos * point.x + sin * point.y, y: -sin * point.x + cos * point.y }
}

/** Screen-aligned coordinates to photo ones. */
function toPhoto(point: Point, angle: number): Point {
	return toScreen(point, -angle)
}

/** The sides the pointer asks for, at least the minimum apart and in the locked aspect. */
function dragSides(box: Box, grip: Point, pointer: Point, aspect: number | null): Box {
	const minWidth = Math.max(MIN_SIDE, MIN_SIDE * (aspect ?? 0))
	const minHeight = aspect === null ? MIN_SIDE : minWidth / aspect
	let { left, top, right, bottom } = box
	if (grip.x < 0) {
		left = Math.min(left + pointer.x, right - minWidth)
	}
	if (grip.x > 0) {
		right = Math.max(right + pointer.x, left + minWidth)
	}
	if (grip.y < 0) {
		top = Math.min(top + pointer.y, bottom - minHeight)
	}
	if (grip.y > 0) {
		bottom = Math.max(bottom + pointer.y, top + minHeight)
	}
	if (aspect === null) {
		return { left, top, right, bottom }
	}
	if (grip.x === 0) {
		const width = (bottom - top) * aspect
		const middle = (box.left + box.right) / 2
		return { left: middle - width / 2, top, right: middle + width / 2, bottom }
	}
	const height = (right - left) / aspect
	if (grip.y === 0) {
		const middle = (box.top + box.bottom) / 2
		return { left, top: middle - height / 2, right, bottom: middle + height / 2 }
	}
	return grip.y < 0 ? { left, top: bottom - height, right, bottom } : { left, top, right, bottom: top + height }
}

/** How far of the way from a valid frame to the target stays on the photo, 0 to 1. */
function reach(start: Crop, target: Crop, size: Size): number {
	const before = overhang(start, size)
	return overhang(target, size).reduce((share, after, side) => {
		const from = before[side]!
		return after > EPSILON ? Math.min(share, Math.max(0, -from) / (after - from)) : share
	}, 1)
}

/** How far the frame sticks out over each side of the photo; negative inside. Linear in the frame. */
function overhang(crop: Crop, size: Size): readonly number[] {
	const half = extent(crop.w, crop.h, crop.angle)
	const x = half.x - size.width / 2
	const y = half.y - size.height / 2
	return [x + crop.cx, x - crop.cx, y + crop.cy, y - crop.cy]
}

/** The frame a share of the way from one to the other. */
function between(from: Crop, to: Crop, share: number): Crop {
	const mix = (a: number, b: number): number => a + (b - a) * share
	return { cx: mix(from.cx, to.cx), cy: mix(from.cy, to.cy), w: mix(from.w, to.w), h: mix(from.h, to.h), angle: from.angle }
}

/** A photo coordinate as a fraction of its side; the middle on a side without pixels. */
function fraction(value: number, side: number): number {
	return (side > 0 ? value / side : 0) + 0.5
}
