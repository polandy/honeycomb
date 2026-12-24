// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const CANVAS = 'canvas'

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

/** The WebGL2 context of a canvas; throws when the browser has none to give. */
export function openContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
	const gl = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: false })
	if (gl === null || gl.isContextLost()) {
		throw new EditingUnavailableError('the browser gives no WebGL2 context')
	}
	return gl
}

/** An empty canvas that is on no page. */
export function createCanvas(): HTMLCanvasElement {
	return document.createElement(CANVAS)
}

/** Whether this browser can draw an edit. */
export function canEdit(canvas: HTMLCanvasElement = createCanvas()): boolean {
	const gl = canvas.getContext('webgl2')
	if (gl === null || gl.isContextLost()) {
		return false
	}
	releaseContext(gl)
	return true
}
