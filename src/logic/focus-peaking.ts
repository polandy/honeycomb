// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Side } from './compare-pair.ts'
import type { CompareView, PaneGeometry, ShareRect } from './compare-view.ts'
import type { Size } from './loupe-zoom.ts'

import { visibleRect } from './compare-view.ts'
import { sharpestOf } from './sharpness.ts'

/** A pixel whose Sobel magnitude `|gx| + |gy|` exceeds this is an edge (ADR 0095). */
export const EDGE_THRESHOLD = 90

/** A RAW-only preview with fewer pixels gets no peaking: it would mark the preview's softness (SERIES-010.19). */
export const PEAKING_MIN_PIXELS = 2_000_000

/** The value a marked pixel has in the mask. */
const MARKED = 255

/** The smallest side the filters can work on. */
const MIN_SIDE = 3

/** Bytes per RGBA pixel. */
const RGBA = 4

/** Fractions of red, green and blue in the grey value (ITU-R BT.601), as the sharpness measure. */
const RED = 0.299
const GREEN = 0.587
const BLUE = 0.114

/** The pixels per megapixel. */
const MEGA = 1_000_000

/** The whole a percentage is of. */
const PERCENT = 100

/** The edges of a drawn part: one byte per pixel, 255 for an edge, and the share of edge pixels. */
export interface EdgeMask {
	readonly width: number
	readonly height: number
	readonly mask: Uint8Array
	readonly share: number
}

/** The source rectangle of a bitmap to draw and the size to draw it at. */
export interface DrawnPart {
	readonly sx: number
	readonly sy: number
	readonly sw: number
	readonly sh: number
	readonly width: number
	readonly height: number
}

/** Which side is sharper by how many percent (null against 0), or both about as sharp. */
export type SharperHint = { readonly kind: 'sharper', readonly side: Side, readonly percent: number | null } | { readonly kind: 'even' }

/** The grey values of an RGBA image. */
function greyOf(rgba: Uint8ClampedArray, pixels: number): Float64Array {
	const grey = new Float64Array(pixels)
	for (let index = 0; index < pixels; index++) {
		const pixel = index * RGBA
		grey[index] = RED * rgba[pixel]! + GREEN * rgba[pixel + 1]! + BLUE * rgba[pixel + 2]!
	}
	return grey
}

/** Marks the pixels whose 3×3 Sobel magnitude exceeds EDGE_THRESHOLD; the border stays unmarked (SERIES-010.16). */
export function edgeMask(rgba: Uint8ClampedArray, width: number, height: number): EdgeMask {
	const grey = greyOf(rgba, width * height)
	const mask = new Uint8Array(width * height)
	let edges = 0
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const at = (dx: number, dy: number) => grey[(y + dy) * width + x + dx]!
			const gx = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1)
			const gy = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1)
			if (Math.abs(gx) + Math.abs(gy) > EDGE_THRESHOLD) {
				mask[y * width + x] = MARKED
				edges++
			}
		}
	}
	return { width, height, mask, share: edges / (width * height) }
}

/** The bitmap's part to draw for a visible part, scaled down to at most its displayed size (SERIES-010.17). */
export function drawnPart(part: ShareRect, bitmap: Size, display: Size): DrawnPart {
	const sx = Math.min(Math.round(part.x * bitmap.width), bitmap.width - 1)
	const sy = Math.min(Math.round(part.y * bitmap.height), bitmap.height - 1)
	const sw = Math.max(1, Math.min(Math.round(part.width * bitmap.width), bitmap.width - sx))
	const sh = Math.max(1, Math.min(Math.round(part.height * bitmap.height), bitmap.height - sy))
	const scale = Math.min(1, display.width / sw, display.height / sh)
	return { sx, sy, sw, sh, width: Math.max(MIN_SIDE, Math.round(sw * scale)), height: Math.max(MIN_SIDE, Math.round(sh * scale)) }
}

/** The visible part of a side's photo on screen, in device pixels. */
export function partDisplay(view: CompareView, geometry: PaneGeometry): Size {
	const part = visibleRect(view, geometry)
	const factor = view.scale * geometry.dpr
	return { width: Math.round(part.width * geometry.image.width * factor), height: Math.round(part.height * geometry.image.height * factor) }
}

/** Whether peaking skips a decoded image: a RAW-only preview under PEAKING_MIN_PIXELS (SERIES-010.19). */
export function peakingSkipped(embeddedPreview: boolean, size: Size): boolean {
	return embeddedPreview && size.width * size.height < PEAKING_MIN_PIXELS
}

/** A pixel count in megapixels with one decimal, as the skip caption names it. */
export function previewMegapixels(pixels: number): string {
	return (pixels / MEGA).toFixed(1)
}

/** The sharper visible part by the 5 % rule of SERIES-006.5, or null while a value is missing (SERIES-010.18). */
export function sharperHint(values: readonly [number | null, number | null]): SharperHint | null {
	const [a, b] = values
	if (a === null || b === null) {
		return null
	}
	const sharpest = sharpestOf(values)
	if (sharpest === null) {
		return { kind: 'even' }
	}
	const [high, low] = sharpest === 0 ? [a, b] : [b, a]
	return { kind: 'sharper', side: sharpest === 0 ? 0 : 1, percent: low === 0 ? null : Math.round(((high - low) / low) * PERCENT) }
}
