// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { HISTOGRAM_BINS } from '../histogram.ts'

/** The bytes of one RGBA pixel. */
const RGBA = 4

/** The levels of one bin. */
const BIN_WIDTH = 256 / HISTOGRAM_BINS

/** The bins of one channel of RGBA pixels, by its byte offset. */
function channelBins(pixels: Uint8ClampedArray, channel: number): number[] {
	const bins = Array.from({ length: HISTOGRAM_BINS }, () => 0)
	for (let at = channel; at < pixels.length; at += RGBA) {
		bins[Math.floor(pixels[at]! / BIN_WIDTH)]! += 1
	}
	return bins
}

/** Counts red, green and blue of RGBA pixels in 64 bins each, with the highest bin apart from the end bins. */
export function rgbHistogram(pixels: Uint8ClampedArray): { r: readonly number[], g: readonly number[], b: readonly number[], peak: number } {
	const r = channelBins(pixels, 0)
	const g = channelBins(pixels, 1)
	const b = channelBins(pixels, 2)
	// Clipped shadows and highlights would flatten the rest of the curves.
	const peak = Math.max(...[r, g, b].flatMap((bins) => bins.slice(1, -1)))
	return { r, g, b, peak }
}
