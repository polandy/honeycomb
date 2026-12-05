// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from './loupe-zoom.ts'

import { LOUPE_TIER } from './image-tiers.ts'

/** The spot every photo of the series compare shows at 100 %, as shares of the hidden part: 0 is the left or top edge, 1 the right or bottom one. */
export interface CropSpot {
	readonly x: number
	readonly y: number
}

/** The spot a crop starts on. */
export const CROP_CENTRE: CropSpot = { x: 0.5, y: 0.5 }

/** The photo's pixel size from the listing, else the loupe tier's long edge in 3:2. */
export function cropImageSize({ width, height }: { width: number | null, height: number | null }): Size {
	return width !== null && height !== null ? { width, height } : { width: LOUPE_TIER, height: LOUPE_TIER * 2 / 3 }
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** One axis moved against a drag of `delta` px; an image that fits the tile has no hidden part to move over. */
function panAxis(share: number, delta: number, tile: number, image: number): number {
	return image > tile ? clamp(share - delta / (image - tile)) : share
}

/** The spot after a drag of `dx`, `dy` CSS pixels on a tile, the photo dragging along with the pointer. */
export function panCrop(spot: CropSpot, dx: number, dy: number, tile: Size, image: Size): CropSpot {
	return { x: panAxis(spot.x, dx, tile.width, image.width), y: panAxis(spot.y, dy, tile.height, image.height) }
}

/** The background of a tile that shows the photo at its own pixel size around `spot`. */
export function cropStyle(spot: CropSpot, image: Size) {
	return { backgroundSize: `${image.width}px ${image.height}px`, backgroundPosition: `${spot.x * 100}% ${spot.y * 100}%` }
}
