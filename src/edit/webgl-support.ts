// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const CANVAS = 'canvas'

/** Thrown where the browser cannot draw an edit: no WebGL2, or a context it took away. */
export class EditingUnavailableError extends Error {
	constructor(cause: string) {
		super(`Editing is not available: ${cause}.`)
	}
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
	// A browser keeps only a few contexts, so the tried one goes back at once.
	gl.getExtension('WEBGL_lose_context')?.loseContext()
	return true
}
