// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { EditPainter } from './edit-painter.ts'
import type { EditSource } from './edit-source.ts'

import { context2dOf, createCanvas } from './webgl-support.ts'

/** Draws an edited photo and encodes it at the size, which is no larger than the pixels its crop keeps. */
export type RenderThumb = (source: EditSource, settings: EditSettings, size: Size) => Promise<Blob>

const JPEG = 'image/jpeg'
const QUALITY = 0.85

/** The canvas as a JPEG; throws where the browser cannot encode it. */
function jpegOf(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => (blob === null ? reject(new Error('The browser could not encode the thumbnail.')) : resolve(blob)), JPEG, QUALITY)
	})
}

/** The picture at a smaller size, halved step by step, so that no pixel is skipped. */
function scaled(picture: HTMLCanvasElement, size: Size, newCanvas: () => HTMLCanvasElement): HTMLCanvasElement {
	let drawn = picture
	while (drawn.width !== size.width || drawn.height !== size.height) {
		const step = { width: Math.max(size.width, Math.ceil(drawn.width / 2)), height: Math.max(size.height, Math.ceil(drawn.height / 2)) }
		const canvas = Object.assign(newCanvas(), step)
		context2dOf(canvas).drawImage(drawn, 0, 0, step.width, step.height)
		drawn = canvas
	}
	return drawn
}

/** The render of the edited thumbnails, on the painter's one WebGL2 context, which the first of them creates. */
export function createTileRenderer(painter: Pick<EditPainter, 'paint'>, newCanvas: () => HTMLCanvasElement = createCanvas): RenderThumb {
	return async (source, settings, size) => {
		const picture = newCanvas()
		painter.paint(picture, source, settings)
		return jpegOf(scaled(picture, size, newCanvas))
	}
}
