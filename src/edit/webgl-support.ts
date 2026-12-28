// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const CANVAS = 'canvas'
const WEBGL2 = 'webgl2'
/** The context every edit is drawn with; a canvas answers a second ask with the same one. */
const CONTEXT_OPTIONS: WebGLContextAttributes = { antialias: false, depth: false, premultipliedAlpha: false }

/** Keeps a 2D canvas in memory: a read from the GPU copies all of it and stops the page. */
export const READABLE = { willReadFrequently: true } as const

/** A canvas an edit can be drawn on. */
export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas

/** Thrown where the browser cannot draw an edit: no WebGL2, or a context it took away. */
export class EditingUnavailableError extends Error {
	constructor(cause: string) {
		super(`Editing is not available: ${cause}.`)
	}
}

/** Thrown for a picture larger than a texture of this device; the smaller preview may still fit. */
export class TextureTooLargeError extends EditingUnavailableError {
	constructor(edge: number, limit: number) {
		super(`the picture is ${edge} px long and this device takes ${limit} px`)
	}
}

/** The canvas events of a context the browser takes away and gives back. */
export const CONTEXT_LOST = 'webglcontextlost'
export const CONTEXT_RESTORED = 'webglcontextrestored'

/** The 2D context of a canvas; throws an EditingUnavailableError without one. */
export function context2dOf(canvas: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
	const context = canvas.getContext('2d', options)
	if (context === null) {
		throw new EditingUnavailableError('the browser gives no 2D context')
	}
	return context
}

/** Gives a context back at once, as a browser keeps only a few. */
export function releaseContext(gl: WebGL2RenderingContext): void {
	gl.getExtension('WEBGL_lose_context')?.loseContext()
}

/** The WebGL2 context of either kind of canvas. */
function webgl2Of(canvas: RenderCanvas): WebGL2RenderingContext | null {
	return canvas instanceof HTMLCanvasElement ? canvas.getContext(WEBGL2, CONTEXT_OPTIONS) : canvas.getContext(WEBGL2, CONTEXT_OPTIONS)
}

/** The WebGL2 context of a canvas; throws when the browser has none to give. */
export function openContext(canvas: RenderCanvas): WebGL2RenderingContext {
	const gl = webgl2Of(canvas)
	if (gl === null || gl.isContextLost()) {
		throw new EditingUnavailableError('the browser gives no WebGL2 context')
	}
	return gl
}

/** An empty canvas that is on no page. */
export function createCanvas(): HTMLCanvasElement {
	return document.createElement(CANVAS)
}

/** A canvas for one large picture: off the page's thread where the browser draws WebGL2 there, else an element on no page. */
export function createRenderCanvas(): RenderCanvas {
	if (typeof OffscreenCanvas !== 'undefined') {
		const canvas = new OffscreenCanvas(1, 1)
		if (webgl2Of(canvas) !== null) {
			return canvas
		}
	}
	return createCanvas()
}

/** Whether this browser can draw an edit. */
export function canEdit(canvas: HTMLCanvasElement = createCanvas()): boolean {
	const gl = canvas.getContext(WEBGL2)
	if (gl === null || gl.isContextLost()) {
		return false
	}
	releaseContext(gl)
	return true
}
