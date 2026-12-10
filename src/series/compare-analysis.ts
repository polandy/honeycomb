// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EdgeMask } from '../logic/focus-peaking.ts'
import type { ClippingMasks, Histogram } from '../logic/histogram.ts'

import { clippingMasks, histogram } from '../logic/histogram.ts'

/** Bytes per RGBA pixel and the offset of its alpha. */
const RGBA = 4
const ALPHA = 3

/** The RGBA pixels of a decoded image. */
export interface Pixels {
	readonly width: number
	readonly height: number
	readonly data: Uint8ClampedArray
}

/** A preview's histogram and its clipping masks at the preview's size (SERIES-010.12). */
export interface PreviewAnalysis {
	readonly histogram: Histogram
	readonly clipping: ClippingMasks & { readonly width: number, readonly height: number }
}

/** The canvas and image the analysis draws with, injected so a test needs no decoder. */
export interface CanvasDom {
	readonly createCanvas: () => HTMLCanvasElement
	readonly loadImage: (url: string) => Promise<HTMLImageElement>
}

/** Loads an image by URL and waits until it is decoded. */
async function loadImage(url: string): Promise<HTMLImageElement> {
	const image = new Image()
	image.src = url
	await image.decode()
	return image
}

const BROWSER_DOM: CanvasDom = { createCanvas: () => document.createElement('canvas'), loadImage }

/** A canvas of the given size with its 2D context, or null where the browser has none. */
function canvasOf(dom: CanvasDom, width: number, height: number): { canvas: HTMLCanvasElement, context: CanvasRenderingContext2D } | null {
	const canvas = dom.createCanvas()
	canvas.width = width
	canvas.height = height
	const context = canvas.getContext('2d')
	return context === null ? null : { canvas, context }
}

/** The pixels of the image at a URL, drawn to a canvas of its natural size. */
async function imagePixels(url: string, dom: CanvasDom = BROWSER_DOM): Promise<Pixels> {
	const image = await dom.loadImage(url)
	const drawn = canvasOf(dom, image.naturalWidth, image.naturalHeight)
	if (drawn === null) {
		throw new Error('No 2D canvas to read the preview')
	}
	drawn.context.drawImage(image, 0, 0)
	return drawn.context.getImageData(0, 0, image.naturalWidth, image.naturalHeight)
}

/** The histogram and clipping masks of pixels. */
function analysePixels(pixels: Pixels): PreviewAnalysis {
	return { histogram: histogram(pixels.data), clipping: { ...clippingMasks(pixels.data), width: pixels.width, height: pixels.height } }
}

/** Analyses the preview at a URL. */
export async function analysePreview(url: string, dom: CanvasDom = BROWSER_DOM): Promise<PreviewAnalysis> {
	return analysePixels(await imagePixels(url, dom))
}

/** Paints both clipping masks onto a canvas, each tinted in its colour; without a 2D context it stays blank. */
export function paintClipping(target: HTMLCanvasElement, clipping: PreviewAnalysis['clipping'], colours: { readonly highlights: string, readonly shadows: string }, dom: CanvasDom = BROWSER_DOM): void {
	const { width, height } = clipping
	target.width = width
	target.height = height
	const context = target.getContext('2d')
	if (context === null) {
		return
	}
	for (const [mask, colour] of [[clipping.highlights, colours.highlights], [clipping.shadows, colours.shadows]] as const) {
		const layer = canvasOf(dom, width, height)
		if (layer === null) {
			return
		}
		const image = layer.context.createImageData(width, height)
		image.data.set(mask)
		layer.context.putImageData(image, 0, 0)
		// Keeps the colour only where the mask is opaque.
		layer.context.globalCompositeOperation = 'source-in'
		layer.context.fillStyle = colour
		layer.context.fillRect(0, 0, width, height)
		context.drawImage(layer.canvas, 0, 0)
	}
}

/** Paints a peaking edge mask onto a canvas, tinted in one colour where it marks an edge (SERIES-010.16). */
export function paintPeaking(target: HTMLCanvasElement, edges: EdgeMask, colour: string): void {
	target.width = edges.width
	target.height = edges.height
	const context = target.getContext('2d')
	if (context === null) {
		return
	}
	const image = context.createImageData(edges.width, edges.height)
	edges.mask.forEach((value, index) => {
		image.data[index * RGBA + ALPHA] = value
	})
	context.putImageData(image, 0, 0)
	// Keeps the colour only where the mask is opaque.
	context.globalCompositeOperation = 'source-in'
	context.fillStyle = colour
	context.fillRect(0, 0, edges.width, edges.height)
}
