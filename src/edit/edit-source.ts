// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AuxMaps } from '../logic/edit/aux.ts'
import type { InputKind, Rgb, WhiteBalance } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'

import { buildAux } from '../logic/edit/aux.ts'
import { createCanvas, EditingUnavailableError } from './webgl-support.ts'

type Pixels = ImageBitmap | HTMLImageElement | ImageData

/** The picture an edit is drawn from. */
export interface EditSource {
	readonly kind: InputKind
	/** The size of the full oriented picture, which the pixels may be a smaller preview of. */
	readonly width: number
	readonly height: number
	/** A RAW only: what its head needs. */
	readonly camera?: { readonly matrix: readonly [Rgb, Rgb, Rgb], readonly asShot: WhiteBalance, readonly baseExposure: number }
	readonly pixels: Pixels
	/** The blurred maps, read at a pixel of the full picture. */
	readonly aux: AuxMaps
}

const RENDERED: InputKind = 'rendered'
const LEVELS = 255
const RGBA_SIZE = 4
/** The long edge of the copy the blurred maps are made from, at most. */
const MAPS_EDGE = 480

/** The size of a picture's copy for the blurred maps. */
export function mapsSize({ width, height }: Size): Size {
	const scale = Math.min(1, MAPS_EDGE / Math.max(width, height))
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The size of the pixels; an image element's own size is the one it is laid out with. */
function sizeOf(image: Pixels): Size {
	return 'naturalWidth' in image ? { width: image.naturalWidth, height: image.naturalHeight } : image
}

/** A canvas of the size and its 2D context. */
function drawingOf({ width, height }: Size, newCanvas: () => HTMLCanvasElement) {
	const canvas = Object.assign(newCanvas(), { width, height })
	const context = canvas.getContext('2d', { willReadFrequently: true })
	if (context === null) {
		throw new EditingUnavailableError('the browser gives no 2D context')
	}
	return { canvas, context }
}

/** The pixels of the picture at a smaller size, halved step by step, so that no pixel is skipped. */
function reduced(image: Pixels, size: Size, newCanvas: () => HTMLCanvasElement): ImageData {
	let drawable: CanvasImageSource
	if ('data' in image) {
		if (image.width === size.width && image.height === size.height) {
			return image
		}
		const { canvas, context } = drawingOf(image, newCanvas)
		context.putImageData(image, 0, 0)
		drawable = canvas
	} else {
		drawable = image
	}
	let { width, height } = sizeOf(image)
	for (;;) {
		width = Math.max(size.width, Math.ceil(width / 2))
		height = Math.max(size.height, Math.ceil(height / 2))
		const { canvas, context } = drawingOf({ width, height }, newCanvas)
		context.drawImage(drawable, 0, 0, width, height)
		if (width === size.width && height === size.height) {
			return context.getImageData(0, 0, width, height)
		}
		drawable = canvas
	}
}

/** An 8-bit picture as an edit source; `size` is that of the full oriented picture. */
export function sourceOfImage(image: Pixels, { width, height }: Size, newCanvas = createCanvas): EditSource {
	const copy = reduced(image, mapsSize(sizeOf(image)), newCanvas)
	const maps = buildAux({
		source: { kind: RENDERED },
		width: copy.width,
		height: copy.height,
		data: Float32Array.from(copy.data.filter((_, index) => index % RGBA_SIZE !== RGBA_SIZE - 1), (level) => level / LEVELS),
	})
	return {
		kind: RENDERED,
		width,
		height,
		pixels: image,
		aux: { at: (x, y) => maps.at((x + 0.5) * copy.width / width - 0.5, (y + 0.5) * copy.height / height - 0.5) },
	}
}
