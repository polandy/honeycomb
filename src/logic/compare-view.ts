// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point, Size } from './loupe-zoom.ts'

import { LOUPE_TIER } from './image-tiers.ts'

/** One photo of the two-photo compare in its pane, the device pixels per CSS pixel with it. */
export interface PaneGeometry {
	readonly pane: Size
	readonly image: Size
	readonly dpr: number
}

/** What a pane shows: CSS pixels per image pixel and the image point at the pane's centre; fit follows the pane. */
export interface CompareView {
	readonly scale: number
	readonly cx: number
	readonly cy: number
	readonly fit: boolean
}

/** Where the scaled photo sits in its pane, in CSS pixels. */
export interface ImageBox {
	readonly left: number
	readonly top: number
	readonly width: number
	readonly height: number
}

/** A part of the photo as shares of its width and height. */
export interface ShareRect {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
}

/** The highest zoom, in device pixels per image pixel. */
const MAX_LEVEL = 4

/** A scale this close above fit counts as fit, so a zoom back by steps lands on it. */
const FIT_TOLERANCE = 1.001

/** How fast the wheel zooms, per pixel of scroll, and a trackpad pinch (a wheel with Ctrl). */
const WHEEL_RATE = 0.0018
const PINCH_RATE = 0.01

/** The pixels of one line of a wheel that scrolls by lines. */
const LINE_PIXELS = 16
const DOM_DELTA_LINE = 1

/** The scale at which the whole photo fits its pane; 1 while either size is unknown. */
export function fitScale({ pane, image }: PaneGeometry): number {
	if (pane.width <= 0 || pane.height <= 0 || image.width <= 0 || image.height <= 0) {
		return 1
	}
	return Math.min(pane.width / image.width, pane.height / image.height)
}

/** The highest scale: 400 % in device pixels, never below fit. */
export function maxScale(geometry: PaneGeometry): number {
	return Math.max(MAX_LEVEL / geometry.dpr, fitScale(geometry))
}

/** The whole photo, centred. */
export function fitView(geometry: PaneGeometry): CompareView {
	return { scale: fitScale(geometry), cx: geometry.image.width / 2, cy: geometry.image.height / 2, fit: true }
}

/** One axis of the centre: the middle where the photo is smaller than its pane, else no edge uncovered. */
function clampAxis(centre: number, length: number, paneLength: number, scale: number): number {
	const half = paneLength / 2 / scale
	if (length * scale <= paneLength) {
		return length / 2
	}
	return Math.min(Math.max(centre, half), length - half)
}

/** Keeps a view within the zoom range and the photo's edges; at fit it centres the photo. */
export function clampView(view: CompareView, geometry: PaneGeometry): CompareView {
	const fit = fitScale(geometry)
	if (view.fit || view.scale <= fit * FIT_TOLERANCE) {
		return fitView(geometry)
	}
	const scale = Math.min(view.scale, maxScale(geometry))
	return {
		scale,
		cx: clampAxis(view.cx, geometry.image.width, geometry.pane.width, scale),
		cy: clampAxis(view.cy, geometry.image.height, geometry.pane.height, scale),
		fit: false,
	}
}

/** Zooms to a scale and keeps the image point under the pane point in place. */
export function zoomAt(view: CompareView, geometry: PaneGeometry, point: Point, scale: number): CompareView {
	const fromCentreX = point.x - geometry.pane.width / 2
	const fromCentreY = point.y - geometry.pane.height / 2
	const imageX = view.cx + fromCentreX / view.scale
	const imageY = view.cy + fromCentreY / view.scale
	return clampView({ scale, cx: imageX - fromCentreX / scale, cy: imageY - fromCentreY / scale, fit: false }, geometry)
}

/** Moves a zoomed photo with the pointer by CSS pixels; a fitted one stays. */
export function panView(view: CompareView, geometry: PaneGeometry, dx: number, dy: number): CompareView {
	if (view.fit) {
		return view
	}
	return clampView({ ...view, cx: view.cx - dx / view.scale, cy: view.cy - dy / view.scale }, geometry)
}

/** Moves the view by shares of the photo, as the position navigator does. */
export function shiftView(view: CompareView, geometry: PaneGeometry, dx: number, dy: number): CompareView {
	return clampView({ ...view, cx: view.cx + dx * geometry.image.width, cy: view.cy + dy * geometry.image.height }, geometry)
}

/** The scaled photo's box in its pane, the view centre at the pane centre. */
export function imageBox(view: CompareView, geometry: PaneGeometry): ImageBox {
	return {
		left: geometry.pane.width / 2 - view.cx * view.scale,
		top: geometry.pane.height / 2 - view.cy * view.scale,
		width: geometry.image.width * view.scale,
		height: geometry.image.height * view.scale,
	}
}

/** The visible part of the photo as shares of it, for the position navigator. */
export function visibleRect(view: CompareView, geometry: PaneGeometry): ShareRect {
	const width = geometry.pane.width / view.scale
	const height = geometry.pane.height / view.scale
	return {
		x: Math.max(0, (view.cx - width / 2) / geometry.image.width),
		y: Math.max(0, (view.cy - height / 2) / geometry.image.height),
		width: Math.min(1, width / geometry.image.width),
		height: Math.min(1, height / geometry.image.height),
	}
}

/** The zoom as device pixels per image pixel: 1 is 100 %. */
export function zoomLevel(view: CompareView, geometry: PaneGeometry): number {
	return view.scale * geometry.dpr
}

/** The zoom factor of one wheel event: up zooms in, a trackpad pinch faster, a line counts as 16 pixels. */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean): number {
	const pixels = deltaMode === DOM_DELTA_LINE ? deltaY * LINE_PIXELS : deltaY
	return Math.exp(-pixels * (pinch ? PINCH_RATE : WHEEL_RATE))
}

/** A picture's size from the listing, its width and height when known. */
export interface ListedSize {
	readonly width: number | null
	readonly height: number | null
}

/** The photo's size: the listing's, turned to the preview's orientation; else the preview at the loupe tier; else 3:2. */
export function imageSize(listed: ListedSize, preview: Size | null): Size {
	if (listed.width !== null && listed.height !== null) {
		const turned = preview !== null && (preview.height > preview.width) !== (listed.height > listed.width)
		return turned ? { width: listed.height, height: listed.width } : { width: listed.width, height: listed.height }
	}
	if (preview !== null) {
		const scale = LOUPE_TIER / Math.max(preview.width, preview.height)
		return { width: preview.width * scale, height: preview.height * scale }
	}
	return { width: LOUPE_TIER, height: LOUPE_TIER * 2 / 3 }
}
