// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point } from '../loupe-zoom.ts'
import type { PixelGrid } from './aux.ts'
import type { Registry } from './registry.ts'
import type { Adjustment, Crop, EditSettings, InputKind, PixelContext, Rgb, Values } from './schema.ts'

import { buildAux } from './aux.ts'
import { clip, luminance, toLinear, toSrgb } from './colour.ts'
import { fullCrop, toScreen } from './geometry.ts'
import { registry } from './registry.ts'
import { isNeutral, neutral } from './schema.ts'

const GAMMA: Adjustment['domain'] = 'gamma'
const CHANNELS = 3
/** The long edge of the preview whose pixel is the distance of the neighbours. */
const PREVIEW = 1024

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

/** The mean luminance of the four neighbours, bilinear where their distance is a fraction of a pixel. */
function neighboursOf(src: PixelGrid, x: number, y: number): number {
	const distance = Math.max(1, Math.max(src.width, src.height) / PREVIEW)
	const whole = Math.floor(distance)
	const towards = (dx: number, dy: number) => {
		const at = (steps: number) => luminance(pixelAt(src, x + dx * steps, y + dy * steps))
		return at(whole) + (at(whole + 1) - at(whole)) * (distance - whole)
	}
	return (towards(1, 0) + towards(-1, 0) + towards(0, 1) + towards(0, -1)) / 4
}

/** The place of a pixel's middle in the crop, along the axes of the turned frame. */
function placeIn(crop: Crop, { width, height }: PixelGrid, x: number, y: number): Point {
	const place = toScreen({ x: x + 0.5 - width / 2 - crop.cx, y: y + 0.5 - height / 2 - crop.cy }, crop.angle)
	return { x: place.x / (crop.w / 2), y: place.y / (crop.h / 2) }
}

/** Renders the settings pixel by pixel with every stage's reference; the crop, in the picture's pixels, only places the vignette. */
export function renderReference(src: PixelGrid, settings: EditSettings, stages: Registry = registry): PixelGrid {
	const { source, width, height } = src
	const head = HEADS[source.kind]
	if (head === undefined) {
		throw new HeadNotAvailableError(source.kind)
	}
	const data = Float32Array.from(src.data)
	if (isNeutral(settings, source)) {
		return { ...src, data }
	}
	const values = { ...neutral(source).values, ...settings.values }
	const ordered = stages.ordered(source.kind)
	const aux = buildAux(src)
	const { crop, grayscale } = settings
	const frame = crop !== null && crop.w > 0 && crop.h > 0 ? crop : fullCrop(src)
	for (let index = 0; index < width * height; index += 1) {
		const x = index % width
		const y = Math.floor(index / width)
		const rgb = pixelAt(src, x, y)
		const ctx: PixelContext = {
			x,
			y,
			width,
			height,
			grayscale,
			luminance: luminance(rgb),
			neighbours: neighboursOf(src, x, y),
			frame: placeIn(frame, src, x, y),
			aux: aux.at(x, y),
		}
		data.set(runTail(head(rgb), ordered, values, ctx), index * CHANNELS)
	}
	return { ...src, data }
}
