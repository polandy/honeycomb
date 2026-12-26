// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RenderLimit } from '../logic/edit/export-size.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { RenderCanvas } from './webgl-support.ts'

import { context2dOf, createCanvas, createRenderCanvas, openContext, READABLE, releaseContext } from './webgl-support.ts'

/** The edge probed first, and the one that holds where no probe does. */
const LARGEST_EDGE = 16384
const SMALLEST_EDGE = 4096
const WHITE = '#fff'

/** What WebGL draws at most on this device, whatever a canvas takes. */
function drawableEdge(canvas: RenderCanvas): number {
	const gl = openContext(canvas)
	try {
		return Math.min(Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)), ...(gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array)) // cast: the type WebGL2 defines for this name
	} finally {
		releaseContext(gl)
	}
}

/** Whether a canvas of the size keeps a pixel in its far corner; over its limit a browser gives an empty one. */
function holdsPixel(canvas: HTMLCanvasElement, { width, height }: Size): boolean {
	canvas.width = width
	canvas.height = height
	const context = context2dOf(canvas, READABLE)
	context.fillStyle = WHITE
	context.fillRect(width - 1, height - 1, 1, 1)
	const [level] = context.getImageData(width - 1, height - 1, 1, 1).data
	return level === 255
}

/** Tells the largest canvas this device renders, by edge and by area, measured once (EDIT-008.4). */
export function canvasLimit(newRenderCanvas: () => RenderCanvas = createRenderCanvas, newCanvas: () => HTMLCanvasElement = createCanvas): () => RenderLimit {
	let known: RenderLimit | null = null

	/** Whether the device holds a canvas of the size, which is freed at once. */
	function holds(size: Size): boolean {
		const canvas = newCanvas()
		try {
			return holdsPixel(canvas, size)
		} catch {
			// A browser may also give no context for a canvas it could not make, or refuse to read it.
			return false
		} finally {
			canvas.width = 0
			canvas.height = 0
		}
	}

	/** The first edge from the longest down, halved and never below the shortest, whose canvas holds; the shortest is not asked again. */
	function firstHeld(longest: number, shortest: number, heightOf: (edge: number) => number): number {
		let edge = longest
		while (edge > shortest && !holds({ width: edge, height: heightOf(edge) })) {
			edge = Math.max(shortest, Math.floor(edge / 2))
		}
		return edge
	}

	/** The largest square that keeps its pixel, and the longest canvas of its area that does. */
	function measured(): RenderLimit {
		const longest = Math.min(LARGEST_EDGE, drawableEdge(newRenderCanvas()))
		const square = firstHeld(longest, Math.min(SMALLEST_EDGE, longest), (edge) => edge)
		const area = square ** 2
		return { edge: firstHeld(longest, square, (edge) => Math.floor(area / edge)), area }
	}

	return () => (known ??= measured())
}
