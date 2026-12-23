// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, SourceFacts } from './schema.ts'

import { luminance } from './colour.ts'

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

const CHANNELS = 3
/** The long edge of the copy the maps are made from, at most. */
const GRID = 480
/** How much smaller again the grid of the large map is. */
const COARSE = 4
const PASSES = 2
/** The box widths (2 r + 1) as shares of a map's long edge: radius 2 of 480, and radius 5 of 120. */
const SMALL_BOX = 5 / GRID
const LARGE_BOX = 11 / (GRID / COARSE)

interface Plane {
	readonly width: number
	readonly height: number
	readonly data: Float64Array
}

/** An index into a typed array that is known to be inside it. */
function read(values: Float32Array | Float64Array, index: number): number {
	return values[index] ?? 0
}

type LineChange = (line: Float64Array) => Float64Array

/** The plane with rows and columns swapped. */
function transpose({ width, height, data }: Plane): Plane {
	return { width: height, height: width, data: data.map((_, index) => read(data, (index % height) * width + Math.floor(index / height))) }
}

/** The plane with every row changed; a change may alter the length of a row. */
function mapRows({ width, height, data }: Plane, change: LineChange): Plane {
	const rows = Array.from({ length: height }, (_, y) => change(data.subarray(y * width, (y + 1) * width)))
	// Every plane here has at least one row.
	const length = rows[0]?.length ?? 0
	const out = { width: length, height, data: new Float64Array(length * height) }
	rows.forEach((row, y) => out.data.set(row, y * length))
	return out
}

/** A change of lines applied along the rows, then along the columns. */
function separable(plane: Plane, horizontal: LineChange, vertical: LineChange): Plane {
	return transpose(mapRows(transpose(mapRows(plane, horizontal)), vertical))
}

/** The line at a shorter length, each value the mean of the span it covers. */
function shrink(length: number): LineChange {
	return (line) => {
		const step = line.length / length
		return Float64Array.from({ length }, (_, index) => {
			const from = index * step
			const to = from + step
			let sum = 0
			for (let k = Math.floor(from); k < Math.min(line.length, Math.ceil(to)); k += 1) {
				sum += (Math.min(k + 1, to) - Math.max(k, from)) * read(line, k)
			}
			return sum / step
		})
	}
}

/** A box blur whose radius may be a fraction, so that it scales with the grid; the ends repeat. */
function box(radius: number): LineChange {
	const whole = Math.floor(radius)
	const part = radius - whole
	return (line) => {
		const at = (index: number) => read(line, Math.min(line.length - 1, Math.max(0, index)))
		return line.map((_, index) => {
			let sum = part * (at(index - whole - 1) + at(index + whole + 1))
			for (let k = -whole; k <= whole; k += 1) {
				sum += at(index + k)
			}
			return sum / (2 * radius + 1)
		})
	}
}

/** The plane smaller by a divisor, never empty. */
function resize(plane: Plane, divisor: number): Plane {
	const size = (edge: number) => Math.max(1, Math.round(edge / divisor))
	return separable(plane, shrink(size(plane.width)), shrink(size(plane.height)))
}

/** The box blur of a map, twice, with a width as a share of its long edge. */
function blur(plane: Plane, share: number): Plane {
	const change = box(Math.max(0, (share * Math.max(plane.width, plane.height) - 1) / 2))
	let out = plane
	for (let pass = 0; pass < PASSES; pass += 1) {
		out = separable(out, change, change)
	}
	return out
}

/** The bilinear value of a map at a pixel of the picture it was made from, as a texture is read. */
function sample(map: Plane, x: number, y: number, size: PixelGrid): number {
	const place = (pixel: number, from: number, to: number) => Math.min(to - 1, Math.max(0, (pixel + 0.5) * to / from - 0.5))
	const u = place(x, size.width, map.width)
	const v = place(y, size.height, map.height)
	const [left, top] = [Math.floor(u), Math.floor(v)]
	const [right, bottom] = [Math.min(map.width - 1, left + 1), Math.min(map.height - 1, top + 1)]
	const value = (column: number, row: number) => read(map.data, row * map.width + column)
	const upper = value(left, top) + (value(right, top) - value(left, top)) * (u - left)
	const lower = value(left, bottom) + (value(right, bottom) - value(left, bottom)) * (u - left)
	return upper + (lower - upper) * (v - top)
}

/** The two blurred luminance maps of a picture; an empty picture has none. */
export function buildAux(grid: PixelGrid): AuxMaps {
	const { width, height, data } = grid
	if (width === 0 || height === 0) {
		return { at: () => ({}) }
	}
	const full: Plane = {
		width,
		height,
		data: Float64Array.from({ length: width * height }, (_, index) => {
			const start = index * CHANNELS
			return luminance([read(data, start), read(data, start + 1), read(data, start + 2)])
		}),
	}
	const copy = resize(full, Math.max(1, Math.max(width, height) / GRID))
	const small = blur(copy, SMALL_BOX)
	const large = blur(resize(copy, COARSE), LARGE_BOX)
	return { at: (x, y) => ({ blurSmall: sample(small, x, y, grid), blurLarge: sample(large, x, y, grid) }) }
}
