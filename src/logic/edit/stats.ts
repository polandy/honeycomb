// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from './aux.ts'
import type { Rgb } from './schema.ts'

import { luminance, toLinear } from './colour.ts'

/** What Auto reads from a picture. */
export interface ImageStats {
	readonly count: number
	/** 256 bins of gamma-encoded luminance. */
	readonly histogram: readonly number[]
	readonly meanSaturation: number
	/** The near-neutral mid-tones; r, g and b are sums of linear light. */
	readonly neutral: { readonly count: number, readonly r: number, readonly g: number, readonly b: number }
}

const CHANNELS = 3
const BINS = 256
/** At or below this 8-bit value of the brightest channel a pixel has no saturation to speak of: noise of black. */
const DARKEST_SATURATED = 5
/** The highest 8-bit value. */
const WHITE = 255
/** Near-neutral pixels: greyish enough to have been grey under another light. */
const NEUTRAL_SATURATION = 0.18
/** Mid-tones only: noise colours the shadows, and clipping colours the highlights. */
const NEUTRAL_DARKEST = 0.2
const NEUTRAL_BRIGHTEST = 0.9

/** The histogram, mean saturation and near-neutral sums of a picture. */
export function imageStats({ width, height, data }: PixelGrid): ImageStats {
	const count = width * height
	const histogram = new Array<number>(BINS).fill(0)
	const neutral = { count: 0, r: 0, g: 0, b: 0 }
	let saturationSum = 0
	for (let index = 0; index < count; index += 1) {
		const start = index * CHANNELS
		const rgb: Rgb = [data[start] ?? 0, data[start + 1] ?? 0, data[start + 2] ?? 0]
		const luma = luminance(rgb)
		const bin = Math.min(BINS - 1, Math.round(luma * (BINS - 1)))
		histogram[bin] = (histogram[bin] ?? 0) + 1
		const high = Math.max(...rgb)
		const saturation = Math.round(high * WHITE) > DARKEST_SATURATED ? (high - Math.min(...rgb)) / high : 0
		saturationSum += saturation
		if (saturation < NEUTRAL_SATURATION && luma > NEUTRAL_DARKEST && luma < NEUTRAL_BRIGHTEST) {
			const [r, g, b] = toLinear(rgb)
			neutral.count += 1
			neutral.r += r
			neutral.g += g
			neutral.b += b
		}
	}
	return { count, histogram, meanSaturation: count > 0 ? saturationSum / count : 0, neutral }
}
