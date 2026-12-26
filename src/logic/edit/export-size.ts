// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { Crop } from './schema.ts'

/** The JPEG quality of each choice in percent. */
export const EXPORT_QUALITIES = { best: 95, high: 90, small: 80 } as const

/** The choice that keeps the size of the source. */
const ORIGINAL = 'original'
/** The other choices, each named after its long edge. */
const LONG_EDGES = { 2560: 2560, 1600: 1600 } as const

type SizeId = typeof ORIGINAL | '2560' | '1600'

/** A size the dialog offers, with the pixels the copy gets. */
interface OfferedSize {
	readonly id: SizeId
	readonly size: Size
}

/** The largest canvas a device renders and encodes. */
export interface RenderLimit {
	/** The longest edge in pixels. */
	readonly edge: number
	/** The most pixels in all. */
	readonly area: number
}

/** Undoes the rounding error of a crop computed from fractions. */
const EPSILON = 1e-6

/** The copy's pixels: the cropped source, no longer than `longEdge`, within the device's `limit`, never enlarged. */
export function exportSize(source: Size, crop: Crop | null, longEdge: number | null, limit: RenderLimit): Size {
	const { width, height } = crop === null ? source : { width: crop.w, height: crop.h }
	const longest = Math.max(width, height)
	const target = Math.min(longest, longEdge ?? longest, Math.floor(limit.edge))
	const scale = longest > 0 ? target / longest : 1
	const size = { width: scaled(width, scale), height: scaled(height, scale) }
	if (size.width * size.height <= limit.area) {
		return size
	}
	// Rounded down, as rounding up could pass the area again.
	const fitting = Math.sqrt(limit.area / (width * height))
	return { width: Math.max(1, Math.floor(width * fitting)), height: Math.max(1, Math.floor(height * fitting)) }
}

/** The sizes of the dialog: Original as far as the device renders it, and each fixed size below that. */
export function offeredSizes(source: Size, crop: Crop | null, limit: RenderLimit): readonly OfferedSize[] {
	const original = exportSize(source, crop, null, limit)
	const longest = Math.max(original.width, original.height)
	const smaller = (['2560', '1600'] as const).filter((id) => LONG_EDGES[id] < longest)
	return [
		{ id: ORIGINAL, size: original },
		...smaller.map((id) => ({ id, size: exportSize(source, crop, LONG_EDGES[id], limit) })),
	]
}

/** An edge in whole pixels, at least one and never above the source's. */
function scaled(edge: number, scale: number): number {
	return Math.max(1, Math.min(Math.floor(edge + EPSILON), Math.round(edge * scale)))
}
