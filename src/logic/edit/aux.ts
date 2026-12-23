// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, SourceFacts } from './schema.ts'

/** A picture as sRGB-encoded values from 0 to 1, three per pixel, row by row. */
export interface PixelGrid {
	readonly source: SourceFacts
	readonly width: number
	readonly height: number
	readonly data: Float32Array
}

/** The blurred maps of a picture, read at one of its pixels. */
export interface AuxMaps {
	at(x: number, y: number): PixelContext['aux']
}

/** The maps the stages of a picture need; none exists yet. */
export function buildAux(_grid: PixelGrid): AuxMaps {
	return { at: () => ({}) }
}
