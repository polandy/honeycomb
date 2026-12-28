// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from './aux.ts'
import type { Rgb } from './schema.ts'

/** A colour in CIELAB under D65: lightness, green to red, blue to yellow. */
export type Lab = readonly [number, number, number]

/** The same function on red, green and blue. */
export function perChannel(rgb: Rgb, change: (channel: number) => number): Rgb {
	return [change(rgb[0]), change(rgb[1]), change(rgb[2])]
}

/** The colour with every channel within 0 to 1. */
export function clip(rgb: Rgb): Rgb {
	return perChannel(rgb, (c) => Math.min(1, Math.max(0, c)))
}

/** One sRGB-encoded channel as linear light. */
export function channelToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** sRGB-encoded values as linear light. */
export function toLinear(rgb: Rgb): Rgb {
	return perChannel(rgb, channelToLinear)
}

/** Linear light as sRGB-encoded values, clipped to black and white. */
export function toSrgb(rgb: Rgb): Rgb {
	return perChannel(clip(rgb), (c) => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
}

const LUMA_R = 0.2126
const LUMA_G = 0.7152
const LUMA_B = 0.0722

/** The luminance weights as the shader writes them. */
export const GLSL_LUMA = `vec3(${LUMA_R}, ${LUMA_G}, ${LUMA_B})`

/** The luminance of a colour in linear light. */
export function luminance(rgb: Rgb): number {
	const [r, g, b] = rgb
	return LUMA_R * r + LUMA_G * g + LUMA_B * b
}

/** The CIELAB transfer: a cube root with a straight part near black. */
function labCurve(ratio: number): number {
	return ratio > 216 / 24389 ? Math.cbrt(ratio) : (24389 / 27 * ratio + 16) / 116
}

/** A colour in linear light as CIELAB. */
export function toLab(linear: Rgb): Lab {
	const [r, g, b] = linear
	// Dividing by the sum of each row makes white exactly neutral.
	const x = labCurve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505)
	const y = labCurve(luminance(linear))
	const z = labCurve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
	return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

const RADIANS = Math.PI / 180
const cosDegrees = (angle: number) => Math.cos(angle * RADIANS)
const sinDegrees = (angle: number) => Math.sin(angle * RADIANS)

/** The hue angle from 0 to 360 degrees. */
function hueOf(a: number, b: number): number {
	return (Math.atan2(b, a) / RADIANS + 360) % 360
}

/** The weight of high chroma, 0 for a grey and near 1 for a vivid colour. */
function chromaWeight(chroma: number): number {
	return Math.sqrt(chroma ** 7 / (chroma ** 7 + 25 ** 7))
}

/** The CIEDE2000 difference of two colours (Sharma, Wu, Dalal 2005). */
export function deltaE00(first: Lab, second: Lab): number {
	const [l1, a1, b1] = first
	const [l2, a2, b2] = second
	const stretch = 1 + 0.5 * (1 - chromaWeight((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2))
	const c1 = Math.hypot(a1 * stretch, b1)
	const c2 = Math.hypot(a2 * stretch, b2)
	const h1 = hueOf(a1 * stretch, b1)
	const h2 = hueOf(a2 * stretch, b2)

	const isGrey = c1 * c2 === 0
	const turn = Math.abs(h2 - h1) > 180 ? 360 : 0
	const hueStep = isGrey ? 0 : h2 - h1 - Math.sign(h2 - h1) * turn
	const lightness = l2 - l1
	const chroma = c2 - c1
	const hue = 2 * Math.sqrt(c1 * c2) * sinDegrees(hueStep / 2)

	const meanL = (l1 + l2) / 2
	const meanC = (c1 + c2) / 2
	const meanH = isGrey ? h1 + h2 : ((h1 + h2 + turn) / 2) % 360

	const hueWeight = 1 - 0.17 * cosDegrees(meanH - 30) + 0.24 * cosDegrees(2 * meanH)
		+ 0.32 * cosDegrees(3 * meanH + 6) - 0.2 * cosDegrees(4 * meanH - 63)
	const dl = lightness / (1 + 0.015 * (meanL - 50) ** 2 / Math.sqrt(20 + (meanL - 50) ** 2))
	const dc = chroma / (1 + 0.045 * meanC)
	const dh = hue / (1 + 0.015 * meanC * hueWeight)
	const rotation = -2 * chromaWeight(meanC) * sinDegrees(60 * Math.exp(-(((meanH - 275) / 25) ** 2)))
	return Math.sqrt(dl ** 2 + dc ** 2 + dh ** 2 + rotation * dc * dh)
}

const CHANNELS = 3
/** The share of pixels the reported percentile leaves below or at it. */
const PERCENTILE = 0.95

/** How far two renders of one size are apart, as CIEDE2000 per pixel: the mean and the 95th percentile. */
export function compareRenders(a: PixelGrid, b: PixelGrid): { mean: number, p95: number } {
	if (a.width !== b.width || a.height !== b.height) {
		throw new Error(`Two renders of different sizes: ${a.width} × ${a.height} and ${b.width} × ${b.height}.`)
	}
	const count = a.width * a.height
	if (count === 0) {
		throw new Error('Two renders without a pixel.')
	}
	const labAt = ({ data }: PixelGrid, start: number) => toLab(toLinear([data[start] ?? 0, data[start + 1] ?? 0, data[start + 2] ?? 0]))
	const differences = Float64Array.from({ length: count }, (_, index) => deltaE00(labAt(a, index * CHANNELS), labAt(b, index * CHANNELS))).sort()
	return {
		mean: differences.reduce((sum, difference) => sum + difference, 0) / count,
		p95: differences[Math.ceil(PERCENTILE * count) - 1] ?? 0,
	}
}
