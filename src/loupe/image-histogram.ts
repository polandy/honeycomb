// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { sizeOfPixels } from '../edit/edit-source.ts'
import { context2dOf, createCanvas, READABLE } from '../edit/webgl-support.ts'
import { rgbHistogram } from '../logic/info-overlay/histogram.ts'

/** The longest edge of the small picture a histogram is counted on. */
export const SAMPLE_EDGE = 256

/** What the browser throws for reading a picture of another origin. */
const BLOCKED = 'SecurityError'

/** Counts a loaded picture on a small copy; null where the browser lets nobody read its pixels. */
export function imageHistogram(image: HTMLImageElement | HTMLCanvasElement): ReturnType<typeof rgbHistogram> | null {
	const { width, height } = sizeOfPixels(image)
	const scale = Math.min(1, SAMPLE_EDGE / Math.max(1, width, height))
	const canvas = createCanvas()
	canvas.width = Math.max(1, Math.round(width * scale))
	canvas.height = Math.max(1, Math.round(height * scale))
	const context = context2dOf(canvas, READABLE)
	context.drawImage(image, 0, 0, canvas.width, canvas.height)
	try {
		return rgbHistogram(context.getImageData(0, 0, canvas.width, canvas.height).data)
	} catch (error) {
		if (error instanceof DOMException && error.name === BLOCKED) {
			return null
		}
		throw error
	}
}
