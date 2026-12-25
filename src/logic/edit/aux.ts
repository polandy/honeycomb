// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelContext, Rgb, SourceFacts } from './schema.ts'

import { channelToLinear, luminance, perChannel } from './colour.ts'

/** A picture as sRGB-encoded values from 0 to 1, three per pixel, row by row. */
export interface PixelGrid {
	readonly source: SourceFacts
	readonly width: number
	readonly height: number
	readonly data: Float32Array
}

/** The blurred maps and the haze of a picture, read at one of its pixels. */
export interface AuxMaps {
	at(x: number, y: number): PixelContext['aux']
}

const CHANNELS = 3
/** The long edge of the copy the maps are made from, at most. */
export const MAPS_EDGE = 480
/** How much smaller again the grid of the large map is. */
const COARSE = 4
const PASSES = 2
/** The box widths (2 r + 1) as shares of a map's long edge: radius 2 of 480, and radius 5 of 120. */
const SMALL_BOX = 5 / MAPS_EDGE
const LARGE_BOX = 11 / (MAPS_EDGE / COARSE)
/** The same for the haze, on the coarse grid: the darkest value within radius 1, then a blur of radius 2. */
const DARKEST_BOX = 3 / (MAPS_EDGE / COARSE)
const HAZE_BOX = 5 / (MAPS_EDGE / COARSE)
/** The airlight is the mean of the haziest hundredth of the coarse grid, but of a few pixels at least. */
const HAZIEST = 0.01
const HAZIEST_MIN = 5
/** The airlight's least value per channel, so that nothing divides by a near black. */
const AIRLIGHT_MIN = 0.5

interface Plane {
	readonly width: number
	readonly height: number
	readonly data: Float64Array
}

/** Red, green and blue as planes of one size. */
type Channels = readonly [Plane, Plane, Plane]

/** An index into a typed array that is known to be inside it. */
function read(values: Float32Array | Float64Array, index: number): number {
	return values[index] ?? 0
}

/** A pass over a plane along one axis: `count` lines of `length` values, `step` apart, the next line `next` further. */
interface Axis {
	readonly length: number
	readonly count: number
	readonly step: number
	readonly next: number
}

const rowsOf = ({ width, height }: Plane): Axis => ({ length: width, count: height, step: 1, next: width })
const columnsOf = ({ width, height }: Plane): Axis => ({ length: height, count: width, step: width, next: 1 })

/** The lines at a shorter length, each value the mean of the span it covers. */
function shrink({ data }: Plane, from: Axis, to: Axis, out: Plane) {
	const span = from.length / to.length
	for (let line = 0; line < from.count; line += 1) {
		for (let index = 0; index < to.length; index += 1) {
			const start = index * span
			const end = start + span
			let sum = 0
			for (let k = Math.floor(start); k < Math.min(from.length, Math.ceil(end)); k += 1) {
				sum += (Math.min(k + 1, end) - Math.max(k, start)) * read(data, line * from.next + k * from.step)
			}
			out.data[line * to.next + index * to.step] = sum / span
		}
	}
}

/** Fills `out` along the axis with a value made from the places around each one. */
type Change = (from: Plane, axis: Axis, radius: number, out: Plane) => void

/** A box blur whose radius may be a fraction, so that it scales with the grid; the ends repeat. */
const box: Change = ({ data }, { length, count, step, next }, radius, out) => {
	const whole = Math.floor(radius)
	const part = radius - whole
	const last = length - 1
	for (let line = 0; line < count; line += 1) {
		const start = line * next
		for (let index = 0; index < length; index += 1) {
			const before = Math.max(0, index - whole - 1)
			const after = Math.min(last, index + whole + 1)
			let sum = part * (read(data, start + before * step) + read(data, start + after * step))
			for (let k = index - whole; k <= index + whole; k += 1) {
				sum += read(data, start + Math.min(last, Math.max(0, k)) * step)
			}
			out.data[start + index * step] = sum / (2 * radius + 1)
		}
	}
}

/** The lowest value around each place; between two whole radii it is mixed, so that it scales with the grid. */
const darkest: Change = ({ data }, { length, count, step, next }, radius, out) => {
	const whole = Math.floor(radius)
	for (let line = 0; line < count; line += 1) {
		const start = line * next
		for (let index = 0; index < length; index += 1) {
			let near = Infinity
			for (let k = Math.max(0, index - whole); k <= Math.min(length - 1, index + whole); k += 1) {
				near = Math.min(near, read(data, start + k * step))
			}
			const before = read(data, start + Math.max(0, index - whole - 1) * step)
			const after = read(data, start + Math.min(length - 1, index + whole + 1) * step)
			out.data[start + index * step] = near + (Math.min(near, before, after) - near) * (radius - whole)
		}
	}
}

/** An empty plane. */
function planeOf(width: number, height: number): Plane {
	return { width, height, data: new Float64Array(width * height) }
}

/** The plane changed along its rows, then along its columns. */
function separable(plane: Plane, change: Change, radius: number): Plane {
	const across = planeOf(plane.width, plane.height)
	const out = planeOf(plane.width, plane.height)
	change(plane, rowsOf(plane), radius, across)
	change(across, columnsOf(plane), radius, out)
	return out
}

/** The radius of a box whose width is a share of the map's long edge. */
function radiusOf({ width, height }: Plane, share: number): number {
	return Math.max(0, (share * Math.max(width, height) - 1) / 2)
}

/** The plane smaller by a divisor, never empty. */
function resize(plane: Plane, divisor: number): Plane {
	const size = (edge: number) => Math.max(1, Math.round(edge / divisor))
	const across = planeOf(size(plane.width), plane.height)
	const out = planeOf(across.width, size(plane.height))
	shrink(plane, rowsOf(plane), rowsOf(across), across)
	shrink(across, columnsOf(across), columnsOf(out), out)
	return out
}

/** The box blur of a map, twice, with a width as a share of its long edge. */
function blur(plane: Plane, share: number): Plane {
	let out = plane
	for (let pass = 0; pass < PASSES; pass += 1) {
		out = separable(out, box, radiusOf(plane, share))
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

/** A map computed from the pixels of three planes of one size. */
function combine(channels: Channels, value: (rgb: Rgb) => number): Plane {
	const [red, green, blue] = channels
	return { ...red, data: red.data.map((r, index) => value([r, read(green.data, index), read(blue.data, index)])) }
}

/** An encoded channel as linear light on the coarse grid. */
function coarseLight(channel: Plane): Plane {
	return resize({ ...channel, data: channel.data.map(channelToLinear) }, COARSE)
}

/** The mean colour of the haziest pixels, those whose darkest channel is the brightest. */
function airlightOf(linear: Channels): Rgb {
	const haze = combine(linear, (rgb) => Math.min(...rgb)).data
	const order = Array.from(haze.keys()).sort((a, b) => read(haze, b) - read(haze, a))
	const haziest = order.slice(0, Math.max(HAZIEST_MIN, Math.round(order.length * HAZIEST)))
	const mean = ({ data }: Plane) => haziest.reduce((sum, index) => sum + read(data, index), 0) / haziest.length
	return perChannel([mean(linear[0]), mean(linear[1]), mean(linear[2])], (channel) => Math.max(AIRLIGHT_MIN, channel))
}

/** How much haze lies over each place, 0 to 1: the lowest channel around it as a share of the airlight. */
function hazeOf(linear: Channels, airlight: Rgb): Plane {
	const [r, g, b] = airlight
	const share = combine(linear, ([red, green, blue]) => Math.min(1, red / r, green / g, blue / b))
	return blur(separable(share, darkest, radiusOf(share, DARKEST_BOX)), HAZE_BOX)
}

/** The blurred luminance maps, the dark channel and the airlight of a picture; an empty picture has none. */
export function buildAux(grid: PixelGrid): AuxMaps {
	const { width, height, data } = grid
	if (width === 0 || height === 0) {
		return { at: () => ({}) }
	}
	const divisor = Math.max(1, Math.max(width, height) / MAPS_EDGE)
	const copyOf = (channel: number) => resize({
		width,
		height,
		data: Float64Array.from({ length: width * height }, (_, index) => read(data, index * CHANNELS + channel)),
	}, divisor)
	const encoded: Channels = [copyOf(0), copyOf(1), copyOf(2)]
	const copy = combine(encoded, luminance)
	const small = blur(copy, SMALL_BOX)
	const large = blur(resize(copy, COARSE), LARGE_BOX)

	const linear: Channels = [coarseLight(encoded[0]), coarseLight(encoded[1]), coarseLight(encoded[2])]
	const airlight = airlightOf(linear)
	const haze = hazeOf(linear, airlight)
	return {
		at: (x, y) => ({
			blurSmall: sample(small, x, y, grid),
			blurLarge: sample(large, x, y, grid),
			darkChannel: sample(haze, x, y, grid),
			airlight,
		}),
	}
}
