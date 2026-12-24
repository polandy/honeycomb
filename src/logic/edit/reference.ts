// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from './aux.ts'
import type { Registry } from './registry.ts'
import type { Adjustment, EditSettings, InputKind, PixelContext, Rgb, Values } from './schema.ts'

import { buildAux } from './aux.ts'
import { clip, toLinear, toSrgb } from './colour.ts'
import { registry } from './registry.ts'
import { isNeutral, neutral } from './schema.ts'

const GAMMA: Adjustment['domain'] = 'gamma'
const CHANNELS = 3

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

/** Renders the settings pixel by pixel with every stage's reference; the crop is geometry and not applied. */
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
	for (let index = 0; index < width * height; index += 1) {
		const x = index % width
		const y = Math.floor(index / width)
		const start = index * CHANNELS
		const [r = 0, g = 0, b = 0] = src.data.subarray(start, start + CHANNELS)
		data.set(runTail(head([r, g, b]), ordered, values, { x, y, width, height, grayscale: settings.grayscale, aux: aux.at(x, y) }), start)
	}
	return { ...src, data }
}
