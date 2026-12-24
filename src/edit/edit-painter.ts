// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../logic/edit/schema.ts'
import type { ImageStats } from '../logic/edit/stats.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { EditSource } from './edit-source.ts'
import type { Renderer } from './renderer.ts'

import { viewTransform } from '../logic/edit/geometry.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { neutral } from '../logic/edit/schema.ts'
import { imageStats } from '../logic/edit/stats.ts'
import { mapsSize, sizeOfPixels } from './edit-source.ts'
import { createRenderer } from './renderer.ts'
import { context2dOf, createCanvas, EditingUnavailableError, TextureTooLargeError } from './webgl-support.ts'

/** Draws edits off the page: the loupe's edited photo and the picture Auto measures. */
export interface EditPainter {
	/** Whether this device can draw the source; a smaller preview may fit where it cannot. */
	accepts(source: EditSource): boolean
	/** Draws the edited photo on the target, as large as the pixels its crop keeps. */
	paint(target: HTMLCanvasElement, source: EditSource, settings: EditSettings): void
	/** The statistics of the unedited photo inside the crop (EDIT-003.1). */
	measure(source: EditSource, settings: EditSettings): ImageStats
}

/** The pixels an area of the photo has, at least one. */
export function pixelsOf(source: EditSource, area: Size): Size {
	const pixels = sizeOfPixels(source.pixels)
	return { width: Math.max(1, Math.round(pixels.width * area.width / source.width)), height: Math.max(1, Math.round(pixels.height * area.height / source.height)) }
}

/** The size of the pixels a crop keeps, at least one. */
export function croppedPixels(source: EditSource, settings: EditSettings): Size {
	const { w, h } = frameOf(settings.crop, source)
	return pixelsOf(source, { width: w, height: h })
}

/** A painter with one WebGL2 context for every picture; it takes a new one once the browser took that away. */
export function createEditPainter(newCanvas: () => HTMLCanvasElement = createCanvas): EditPainter {
	let current: { readonly canvas: HTMLCanvasElement, readonly renderer: Renderer } | null = null
	let loaded: EditSource | null = null

	/** The shared canvas and its renderer, made for the first picture. */
	function shared() {
		if (current === null) {
			const canvas = newCanvas()
			current = { canvas, renderer: createRenderer(canvas) }
		}
		return current
	}

	/** Draws on the shared canvas at the size and hands it over while it holds the picture. */
	function draw<T>(source: EditSource, settings: EditSettings, size: Size, use: (canvas: HTMLCanvasElement, renderer: Renderer) => T): T {
		const { canvas, renderer } = shared()
		if (loaded !== source) {
			renderer.setSource(source)
			loaded = source
		}
		renderer.draw(settings, { ...viewTransform(frameOf(settings.crop, source), source, false), canvas: size })
		return use(canvas, renderer)
	}

	/** Draws, once more on a new context when the browser took the old one away. */
	function drawn<T>(source: EditSource, settings: EditSettings, size: Size, use: (canvas: HTMLCanvasElement, renderer: Renderer) => T): T {
		const hadContext = current !== null
		try {
			return draw(source, settings, size, use)
		} catch (error) {
			if (!(error instanceof EditingUnavailableError) || error instanceof TextureTooLargeError || !hadContext) {
				throw error
			}
			current?.renderer.dispose()
			current = null
			loaded = null
			return draw(source, settings, size, use)
		}
	}

	return {
		accepts: (source) => shared().renderer.accepts(source),
		paint: (target, source, settings) => {
			const size = croppedPixels(source, settings)
			drawn(source, settings, size, (canvas) => {
				const context = context2dOf(target)
				// Setting the size clears the target, so it is set only right before the copy.
				Object.assign(target, size)
				context.drawImage(canvas, 0, 0)
			})
		},
		measure: (source, settings) => {
			const frame = frameOf(settings.crop, source)
			const unedited = { ...neutral({ kind: source.kind }), crop: settings.crop }
			return drawn(source, unedited, mapsSize({ width: frame.w, height: frame.h }), (_canvas, renderer) => imageStats(renderer.readPixels()))
		},
	}
}
