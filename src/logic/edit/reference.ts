// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point, Size } from '../loupe-zoom.ts'
import type { PixelGrid } from './aux.ts'
import type { Registry } from './registry.ts'
import type { Adjustment, Crop, EditSettings, InputKind, PixelContext, Rgb, Values } from './schema.ts'

import { buildAux } from './aux.ts'
import { clip, luminance, toLinear, toSrgb } from './colour.ts'
import { fullCrop, toScreen, viewTransform } from './geometry.ts'
import { registry } from './registry.ts'
import { isNeutral, neutral } from './schema.ts'

const GAMMA: Adjustment['domain'] = 'gamma'
const CHANNELS = 3
/** The long edge of the preview whose pixel is the distance of the neighbours. */
export const NEIGHBOUR_PREVIEW = 1024

/** Turns a source pixel into the linear light the shared stages start from. */
type Head = (rgb: Rgb) => Rgb

const HEADS: Readonly<Partial<Record<InputKind, Head>>> = { rendered: toLinear }

/** Thrown for a picture whose input kind has no head yet. */
export class HeadNotAvailableError extends Error {
	constructor(kind: InputKind) {
		super(`head not available for the input kind ${kind}`)
	}
}

/** The stages both kinds share, each in its domain, then the encoding; a gamma stage gets and leaves 0 to 1. */
function runTail(linear: Rgb, stages: readonly Adjustment[], values: Values, ctx: PixelContext): Rgb {
	let rgb = linear
	let isEncoded = false
	for (const stage of stages) {
		const needsEncoded = stage.domain === GAMMA
		if (needsEncoded !== isEncoded) {
			rgb = needsEncoded ? toSrgb(rgb) : toLinear(rgb)
			isEncoded = needsEncoded
		}
		rgb = stage.reference(rgb, values, ctx)
		if (isEncoded) {
			rgb = clip(rgb)
		}
	}
	return isEncoded ? rgb : toSrgb(rgb)
}

/** The colour of a pixel; past the edge the last one repeats. */
function pixelAt({ width, height, data }: PixelGrid, x: number, y: number): Rgb {
	const column = Math.min(width - 1, Math.max(0, x))
	const row = Math.min(height - 1, Math.max(0, y))
	const start = (row * width + column) * CHANNELS
	return [data[start] ?? 0, data[start + 1] ?? 0, data[start + 2] ?? 0]
}

/** The colour between the pixels, bilinear in the encoded values as a texture is read. */
function sampleAt(src: PixelGrid, x: number, y: number): Rgb {
	const [left, top] = [Math.floor(x), Math.floor(y)]
	const mix = (from: Rgb, to: Rgb, share: number): Rgb => share === 0
		? from
		: [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share]
	const rowAt = (row: number) => mix(pixelAt(src, left, row), pixelAt(src, left + 1, row), x - left)
	return mix(rowAt(top), rowAt(top + 1), y - top)
}

/** The mean luminance of the four neighbours, bilinear where their distance is a fraction of a pixel. */
function neighboursOf(src: PixelGrid, x: number, y: number): number {
	const distance = Math.max(1, Math.max(src.width, src.height) / NEIGHBOUR_PREVIEW)
	const at = (dx: number, dy: number) => luminance(sampleAt(src, x + dx * distance, y + dy * distance))
	return (at(1, 0) + at(-1, 0) + at(0, 1) + at(0, -1)) / 4
}

/** The crop an edit is drawn with: its own, or the whole picture where it has none or an empty one. */
export function frameOf(crop: Crop | null, size: Size): Crop {
	return crop !== null && crop.w > 0 && crop.h > 0 ? crop : fullCrop(size)
}

/** Where each pixel of the output lies from the photo's centre: in the crop, or on the whole picture without an output. */
function placesOf(src: Size, frame: Crop, output: Size | undefined): (column: number, row: number) => Point {
	const shown = output === undefined ? fullCrop(src) : frame
	const { width, height } = output ?? src
	const { centre, size } = viewTransform(shown, src, false)
	return (column, row) => toScreen({
		x: (column + 0.5 - width / 2) * (size.width / width) + centre.x,
		y: (row + 0.5 - height / 2) * (size.height / height) + centre.y,
	}, -shown.angle)
}

/** The place of a point of the photo in the crop, along the axes of the turned frame. */
function placeIn(crop: Crop, point: Point): Point {
	const place = toScreen({ x: point.x - crop.cx, y: point.y - crop.cy }, crop.angle)
	return { x: place.x / (crop.w / 2), y: place.y / (crop.h / 2) }
}

/**
 * Renders the settings pixel by pixel with every stage's reference. With an output size it draws what the crop shows,
 * black outside the photo; without one the whole picture, where the crop only places the vignette.
 */
export function renderReference(src: PixelGrid, settings: EditSettings, output?: Size, stages: Registry = registry): PixelGrid {
	const { source } = src
	const head = HEADS[source.kind]
	if (head === undefined) {
		throw new HeadNotAvailableError(source.kind)
	}
	const { width, height } = output ?? src
	const data = new Float32Array(width * height * CHANNELS)
	const { crop, grayscale } = settings
	const frame = frameOf(crop, src)
	const placeOf = placesOf(src, frame, output)
	const isPlain = isNeutral({ ...settings, crop: null }, source)
	const values = { ...neutral(source).values, ...settings.values }
	const ordered = stages.ordered(source.kind)
	const aux = buildAux(src)
	for (let index = 0; index < width * height; index += 1) {
		const point = placeOf(index % width, Math.floor(index / width))
		if (Math.abs(point.x) >= src.width / 2 || Math.abs(point.y) >= src.height / 2) {
			continue
		}
		const x = point.x + src.width / 2 - 0.5
		const y = point.y + src.height / 2 - 0.5
		const rgb = sampleAt(src, x, y)
		if (isPlain) {
			data.set(rgb, index * CHANNELS)
			continue
		}
		const ctx: PixelContext = {
			x,
			y,
			width: src.width,
			height: src.height,
			grayscale,
			luminance: luminance(rgb),
			neighbours: neighboursOf(src, x, y),
			frame: placeIn(frame, point),
			aux: aux.at(x, y),
		}
		data.set(runTail(head(rgb), ordered, values, ctx), index * CHANNELS)
	}
	return { source, width, height, data }
}
