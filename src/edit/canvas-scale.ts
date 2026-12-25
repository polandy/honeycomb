// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../logic/loupe-zoom.ts'
import type { RenderCanvas } from './webgl-support.ts'

import { context2dOf, createCanvas } from './webgl-support.ts'

/** The MIME type of every picture honeycomb encodes. */
export const JPEG_TYPE = 'image/jpeg'

/** The picture at a smaller size, halved step by step, so that no pixel is skipped. */
export function scaledCanvas(picture: CanvasImageSource, from: Size, size: Size, newCanvas: () => HTMLCanvasElement = createCanvas, options?: CanvasRenderingContext2DSettings): HTMLCanvasElement {
	let drawn = picture
	let { width, height } = from
	for (;;) {
		width = Math.max(size.width, Math.ceil(width / 2))
		height = Math.max(size.height, Math.ceil(height / 2))
		const canvas = Object.assign(newCanvas(), { width, height })
		context2dOf(canvas, options).drawImage(drawn, 0, 0, width, height)
		if (width === size.width && height === size.height) {
			return canvas
		}
		drawn = canvas
	}
}

/** The canvas as a JPEG of the quality from 0 to 1; null where the browser cannot encode it. */
export function jpegOf(canvas: RenderCanvas, quality: number): Promise<Blob | null> {
	return canvas instanceof HTMLCanvasElement
		? new Promise((resolve) => canvas.toBlob(resolve, JPEG_TYPE, quality))
		: canvas.convertToBlob({ type: JPEG_TYPE, quality })
}
