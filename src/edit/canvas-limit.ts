// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RenderCanvas } from './webgl-support.ts'

import { context2dOf, createCanvas, createRenderCanvas, openContext, READABLE, releaseContext } from './webgl-support.ts'

/** The edge probed first and the one probed last, which also holds where no probe does. */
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

/** Whether a square canvas of the edge keeps a pixel in its far corner; over its limit a browser gives an empty one. */
function holdsPixel(canvas: HTMLCanvasElement, edge: number): boolean {
	canvas.width = edge
	canvas.height = edge
	const context = context2dOf(canvas, READABLE)
	context.fillStyle = WHITE
	context.fillRect(edge - 1, edge - 1, 1, 1)
	const [level] = context.getImageData(edge - 1, edge - 1, 1, 1).data
	return level === 255
}

/** Tells the longest edge this device renders, measured once (EDIT-008.4). */
export function canvasLimit(newRenderCanvas: () => RenderCanvas = createRenderCanvas, newCanvas: () => HTMLCanvasElement = createCanvas): () => number {
	let known: number | null = null

	/** Whether the device holds the edge, on a canvas that is freed at once. */
	function holds(edge: number): boolean {
		const canvas = newCanvas()
		try {
			return holdsPixel(canvas, edge)
		} catch {
			// A browser may also give no context for a canvas it could not make, or refuse to read it.
			return false
		} finally {
			canvas.width = 0
			canvas.height = 0
		}
	}

	/** The largest probe that keeps its pixel. */
	function measured(): number {
		const drawable = drawableEdge(newRenderCanvas())
		let edge = Math.min(LARGEST_EDGE, drawable)
		while (!holds(edge) && edge > SMALLEST_EDGE) {
			edge = Math.max(SMALLEST_EDGE, Math.floor(edge / 2))
		}
		return edge
	}

	return () => (known ??= measured())
}
