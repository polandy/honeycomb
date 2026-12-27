// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { EditSource } from './edit-source.ts'
import type { Renderer, View } from './renderer.ts'
import type { RenderCanvas } from './webgl-support.ts'

import { viewTransform } from '../logic/edit/geometry.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { JPEG_TYPE, jpegOf, scaledCanvas } from './canvas-scale.ts'
import { croppedPixels } from './edit-painter.ts'
import { sizeOfPixels } from './edit-source.ts'
import { tilesOf } from './export-tiles.ts'
import { createRenderer } from './renderer.ts'
import { context2dOf, createCanvas, createRenderCanvas, READABLE } from './webgl-support.ts'

/** Thrown where the device draws or encodes no copy at the size; a smaller one may work. */
export class ExportRenderError extends Error {}

/** What a test replaces. */
interface RenderSeams {
	readonly newRenderCanvas?: () => RenderCanvas
	readonly newCanvas?: () => HTMLCanvasElement
}

const PERCENT = 100

/** Sets the canvas to no pixels, which frees its memory before the collector comes. */
function free(canvas: RenderCanvas): void {
	canvas.width = 0
	canvas.height = 0
}

/** The source halved while its crop has twice the copy's pixels, as the shader would skip some of them. */
function fitting(source: EditSource, settings: EditSettings, size: Size, newCanvas: () => HTMLCanvasElement): EditSource {
	const { pixels } = source
	const kept = croppedPixels(source, settings)
	const halvings = Math.floor(Math.log2(Math.max(1, Math.min(kept.width / size.width, kept.height / size.height))))
	if (halvings === 0 || 'data' in pixels) {
		return source
	}
	const from = sizeOfPixels(pixels)
	const share = 2 ** halvings
	return { ...source, pixels: scaledCanvas(pixels, from, { width: Math.ceil(from.width / share), height: Math.ceil(from.height / share) }, newCanvas) }
}

/** The bytes of a canvas as a JPEG; throws where the browser gives none. */
async function encoded(canvas: RenderCanvas, quality: number): Promise<Uint8Array> {
	const blob = await jpegOf(canvas, quality / PERCENT)
	if (blob === null || blob.type !== JPEG_TYPE) {
		throw new ExportRenderError('The browser encoded no JPEG.')
	}
	return new Uint8Array(await blob.arrayBuffer())
}

/** Draws the edit at the view's size: in one pass, or in tiles put together on a canvas in memory where the drawing buffer is smaller. */
function drawn(renderer: Renderer, canvas: RenderCanvas, settings: EditSettings, view: View, newCanvas: () => HTMLCanvasElement): RenderCanvas {
	const tiles = tilesOf(view.canvas, renderer.tileOf(view.canvas))
	if (tiles.length === 1) {
		renderer.draw(settings, view)
		return canvas
	}
	const { width, height } = view.canvas
	const whole = Object.assign(newCanvas(), { width, height })
	const context = context2dOf(whole, READABLE)
	for (const area of tiles) {
		renderer.draw(settings, view, { area })
		context.drawImage(canvas, area.left, area.top)
	}
	return whole
}

/** Draws the edited picture at the size, off the page, and encodes it as a JPEG of the quality in percent (EDIT-008.10). */
export async function renderExport(source: EditSource, settings: EditSettings, size: Size, quality: number, { newRenderCanvas = createRenderCanvas, newCanvas = createCanvas }: RenderSeams = {}): Promise<Uint8Array> {
	const canvas = newRenderCanvas()
	const made: HTMLCanvasElement[] = []
	const track = () => {
		made.push(newCanvas())
		return made.at(-1)!
	}
	const renderer = createRenderer(canvas)
	try {
		renderer.setSource(fitting(source, settings, size, track))
		const view = { ...viewTransform(frameOf(settings.crop, source), source, false), canvas: size }
		// Asked for before anything else runs, as the browser clears the canvas afterwards.
		return await encoded(drawn(renderer, canvas, settings, view, track), quality)
	} catch (error) {
		throw error instanceof ExportRenderError ? error : new ExportRenderError('The device could not render the copy.', { cause: error })
	} finally {
		renderer.dispose();
		[canvas, ...made].forEach(free)
	}
}
