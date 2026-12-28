// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { EditPainter } from './edit-painter.ts'
import type { EditSource } from './edit-source.ts'

import { jpegOf, scaledCanvas } from './canvas-scale.ts'
import { context2dOf, createCanvas, READABLE } from './webgl-support.ts'

/** Draws an edited photo and encodes it at the size, which is no larger than the pixels its crop keeps. */
export type RenderThumb = (source: EditSource, settings: EditSettings, size: Size) => Promise<Blob>

const QUALITY = 0.85

/** The render of the edited thumbnails, on the painter's one WebGL2 context, which the first of them creates. */
export function createTileRenderer(painter: Pick<EditPainter, 'prepare' | 'pixels'>, newCanvas: () => HTMLCanvasElement = createCanvas): RenderThumb {
	return async (source, settings, size) => {
		await painter.prepare(source, settings)
		const { width, height, data } = painter.pixels(source, settings)
		const picture = Object.assign(newCanvas(), { width, height })
		const context = context2dOf(picture, READABLE)
		const image = context.createImageData(width, height)
		image.data.set(data)
		context.putImageData(image, 0, 0)
		const isSized = picture.width === size.width && picture.height === size.height
		const blob = await jpegOf(isSized ? picture : scaledCanvas(picture, picture, size, newCanvas, READABLE), QUALITY)
		if (blob === null) {
			throw new Error('The browser could not encode the thumbnail.')
		}
		return blob
	}
}
