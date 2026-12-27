// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../logic/loupe-zoom.ts'
import type { CanvasArea } from './renderer.ts'

/** The areas that cover a picture without a gap or an overlap, row by row, none larger than the tile. */
export function tilesOf(picture: Size, tile: Size): readonly CanvasArea[] {
	const [columns, rows] = [Math.ceil(picture.width / tile.width), Math.ceil(picture.height / tile.height)]
	return Array.from({ length: columns * rows }, (_, index) => {
		const [left, top] = [index % columns * tile.width, Math.floor(index / columns) * tile.height]
		return { left, top, width: Math.min(tile.width, picture.width - left), height: Math.min(tile.height, picture.height - top) }
	})
}
