// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The bins of the luminance histogram. */
export const HISTOGRAM_BINS = 64

/** A luminance from this level up counts as clipped highlight, up to this one as clipped shadow. */
const HIGHLIGHT_FROM = 250
const SHADOW_UP_TO = 7

/** The bytes of one RGBA pixel. */
const RGBA = 4
const OPAQUE = 255

/** The luminance histogram of a photo with the shares of clipped highlights and shadows, in percent. */
export interface Histogram {
	readonly bins: readonly number[]
	readonly max: number
	readonly highlights: number
	readonly shadows: number
}

/** The alpha masks of the clipped highlights and shadows, one RGBA pixel per photo pixel. */
export interface ClippingMasks {
	readonly highlights: Uint8ClampedArray
	readonly shadows: Uint8ClampedArray
}

/** The luminance of a pixel, Rec. 709 weights in integer steps of 1/256. */
export function luminance(red: number, green: number, blue: number): number {
	return (red * 54 + green * 183 + blue * 19) >> 8
}

/** The luminance of the pixel at a byte offset. */
function luminanceAt(pixels: Uint8ClampedArray, at: number): number {
	return luminance(pixels[at]!, pixels[at + 1]!, pixels[at + 2]!)
}

/** Counts the luminance of RGBA pixels in 64 bins with the shares of clipped highlights and shadows. */
export function histogram(pixels: Uint8ClampedArray): Histogram {
	const bins = Array.from({ length: HISTOGRAM_BINS }, () => 0)
	let highlights = 0
	let shadows = 0
	for (let at = 0; at < pixels.length; at += RGBA) {
		const level = luminanceAt(pixels, at)
		bins[level >> 2]! += 1
		highlights += level >= HIGHLIGHT_FROM ? 1 : 0
		shadows += level <= SHADOW_UP_TO ? 1 : 0
	}
	const count = pixels.length / RGBA
	const share = (clipped: number) => count === 0 ? 0 : clipped / count * 100
	return { bins, max: Math.max(...bins), highlights: share(highlights), shadows: share(shadows) }
}

/** Marks the clipped highlights and shadows of RGBA pixels as opaque in two alpha masks. */
export function clippingMasks(pixels: Uint8ClampedArray): ClippingMasks {
	const highlights = new Uint8ClampedArray(pixels.length)
	const shadows = new Uint8ClampedArray(pixels.length)
	for (let at = 0; at < pixels.length; at += RGBA) {
		const level = luminanceAt(pixels, at)
		highlights[at + 3] = level >= HIGHLIGHT_FROM ? OPAQUE : 0
		shadows[at + 3] = level <= SHADOW_UP_TO ? OPAQUE : 0
	}
	return { highlights, shadows }
}
