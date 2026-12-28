// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PixelGrid } from '../logic/edit/aux.ts'
import type { viewTransform } from '../logic/edit/geometry.ts'
import type { Adjustment, EditSettings, InputKind, Rgb, SourceFacts } from '../logic/edit/schema.ts'
import type { Size } from '../logic/loupe-zoom.ts'
import type { EditSource } from './edit-source.ts'
import type { EditProgram } from './gl-program.ts'
import type { RenderCanvas } from './webgl-support.ts'

import { adjustments } from '../logic/edit/adjustments/index.ts'
import { beforeOf } from '../logic/edit/compare.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { createRegistry } from '../logic/edit/registry.ts'
import { neutralValue } from '../logic/edit/schema.ts'
import { mapsSize, sizeOfPixels } from './edit-source.ts'
import { buildProgram, compileProgram } from './gl-program.ts'
import { CONTEXT_LOST, CONTEXT_RESTORED, EditingUnavailableError, openContext, releaseContext, TextureTooLargeError } from './webgl-support.ts'

/** What the canvas shows: the view of the geometry, and the canvas in device pixels. */
export type View = ReturnType<typeof viewTransform> & { readonly canvas: Size }

/** Whole pixels of the canvas, from its top left. */
export interface CanvasArea extends Size {
	readonly left: number
	readonly top: number
}

/** What the edit model needs to know about the source's pixels. */
export function factsOf({ kind, camera }: EditSource): SourceFacts {
	return camera === undefined ? { kind } : { kind, asShot: camera.asShot }
}

/** Four bytes per pixel, from the top row down. */
export interface RgbaPixels extends Size {
	readonly data: Uint8ClampedArray
}

/** Draws one picture at a time with an edit on a canvas. */
export interface Renderer {
	/** Whether the pixels fit this device's textures. */
	accepts(source: EditSource): boolean
	/** Whether the browser took the context away. */
	isAway(): boolean
	/** Throws a TextureTooLargeError for pixels this device cannot take, and keeps the picture before. */
	setSource(source: EditSource): void
	/** In the area `split` the picture stays unedited; of the whole canvas only `area` is drawn. Throws an EditingUnavailableError while the context is away. */
	draw(settings: EditSettings, view: View, parts?: { readonly split?: CanvasArea | null, readonly area?: CanvasArea }): void
	/** The largest part of a canvas this device draws at once: all of it, or it halved along its longer edge until it fits. */
	tileOf(size: Size): Size
	/** Draws like `draw`, and resolves once the device has drawn it, or the context is away; the page goes on meanwhile. */
	warmUp(settings: EditSettings, view: View): Promise<void>
	/** The RGBA pixels of the picture just drawn, from the top row down; read in the same task as the draw. */
	readRgba(): RgbaPixels
	/** The last picture; a pixel outside the photo is black. */
	readPixels(): PixelGrid
	/** The last picture's RGBA pixels at no more than `maxEdge`, bottom row first, without the split; the canvas stays as it is. */
	sample(maxEdge: number): Uint8ClampedArray
	/** How long the last picture took to draw; null before the first. */
	frameMs(): number | null
	dispose(): void
}

/** What a test replaces. */
interface Seams {
	readonly clock?: () => number
	/** Resolves with the page's next frame. */
	readonly nextFrame?: () => Promise<void>
	readonly registered?: readonly Adjustment[]
}

/** The textures of a source and the one value of its maps that is the same everywhere. */
interface Pictures {
	readonly textures: readonly WebGLTexture[]
	readonly airlight: Rgb
}

const LEVELS = 255
const RGBA_SIZE = 4
const RGB_SIZE = 3
const NO_AIRLIGHT: Rgb = [0, 0, 0]

/** The whole canvas of a view as an area. */
function wholeOf({ canvas }: View): CanvasArea {
	// Read by name, as a picture's size may be getters, which a spread drops.
	return { left: 0, top: 0, width: canvas.width, height: canvas.height }
}

/** Resolves with the page's next frame. */
function pageFrame(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => resolve())
	})
}

/** The unit of the texture a sample is drawn into; the picture and its maps keep theirs. */
const SAMPLE_UNIT = 2

/** A blurred map's value for the shader. */
function mapValue(value: number | Rgb | undefined): number {
	return typeof value === 'number' ? value : 0
}

/** The maps of a source as one grid of four values: small blur, large blur, dark channel, nothing. */
function mapsOf(source: EditSource): Size & { data: Float32Array } {
	const { width, height } = mapsSize(source)
	const data = new Float32Array(width * height * RGBA_SIZE)
	for (let index = 0; index < width * height; index += 1) {
		const x = (index % width + 0.5) * source.width / width - 0.5
		const y = (Math.floor(index / width) + 0.5) * source.height / height - 0.5
		const { blurSmall, blurLarge, darkChannel } = source.aux.at(x, y)
		data.set([mapValue(blurSmall), mapValue(blurLarge), mapValue(darkChannel)], index * RGBA_SIZE)
	}
	return { width, height, data }
}

/** A texture read bilinearly, its edge repeated, bound to its unit; `fill` uploads the pixels. */
function createTexture(gl: WebGL2RenderingContext, unit: number, fill: () => void): WebGLTexture {
	const texture = gl.createTexture()
	gl.activeTexture(gl.TEXTURE0 + unit)
	gl.bindTexture(gl.TEXTURE_2D, texture)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
	fill()
	return texture
}

/** Uploads the picture as it is stored, and its maps as half floats. */
function upload(gl: WebGL2RenderingContext, source: EditSource): Pictures {
	const maps = mapsOf(source)
	gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
	gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
	const textures = [
		createTexture(gl, 0, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source.pixels)),
		createTexture(gl, 1, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, maps.width, maps.height, 0, gl.RGBA, gl.FLOAT, maps.data)),
	]
	const { airlight } = source.aux.at(0, 0)
	return { textures, airlight: typeof airlight === 'object' ? airlight : NO_AIRLIGHT }
}

/** The bytes WebGL reads, bottom row first, as a grid from the top row down. */
function gridOf(kind: InputKind, { width, height }: Size, bytes: Uint8Array): PixelGrid {
	const data = Float32Array.from({ length: width * height * RGB_SIZE }, (_, index) => {
		const pixel = Math.floor(index / RGB_SIZE)
		const row = height - 1 - Math.floor(pixel / width)
		return (bytes[(row * width + pixel % width) * RGBA_SIZE + index % RGB_SIZE] ?? 0) / LEVELS
	})
	return { source: { kind }, width, height, data }
}

/** A renderer on a canvas of its own; throws an EditingUnavailableError without WebGL2. */
export function createRenderer(canvas: RenderCanvas, { clock = () => performance.now(), registered = adjustments, nextFrame = pageFrame }: Seams = {}): Renderer {
	const gl = openContext(canvas)
	const maxTexture = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))
	const registry = createRegistry(registered)
	const events = new AbortController()
	let source: EditSource | null = null
	let last: { readonly settings: EditSettings, readonly view: View, readonly split: CanvasArea | null, readonly area: CanvasArea } | null = null
	let program: { readonly kind: InputKind, readonly compiled: EditProgram } | null = null
	let pictures: Pictures | null = null
	let ms: number | null = null
	let isDisposed = false

	const assertAlive = () => {
		if (isDisposed) {
			throw new Error('The renderer is disposed.')
		}
	}
	const edgeOf = ({ pixels }: EditSource) => {
		const { width, height } = sizeOfPixels(pixels)
		return Math.max(width, height)
	}
	const accepts = (next: EditSource) => edgeOf(next) <= maxTexture
	const free = () => {
		pictures?.textures.forEach((texture) => gl.deleteTexture(texture))
		pictures = null
	}
	const load = (next: EditSource) => {
		if (program?.kind !== next.kind) {
			const compiled = compileProgram(gl, buildProgram(registered, next.kind))
			program?.compiled.dispose()
			program = { kind: next.kind, compiled }
		}
		free()
		pictures = upload(gl, next)
	}
	/** Loads the source; while the context is away the restored event does it. */
	const loadOrWait = (next: EditSource) => {
		try {
			load(next)
		} catch (error) {
			if (!(error instanceof EditingUnavailableError)) {
				throw error
			}
		}
	}
	/** What draws the source with an edit into the bound target. */
	const brush = (view: View, crop: EditSettings['crop']) => {
		if (source === null) {
			throw new Error('The renderer has no source.')
		}
		if (gl.isContextLost() || program === null || pictures === null) {
			throw new EditingUnavailableError('the browser took the WebGL2 context away')
		}
		const { kind, width, height } = source
		const { w, h, angle } = frameOf(crop, source)
		const { compiled } = program
		const { airlight } = pictures
		const facts = factsOf(source)
		const show = (edit: EditSettings) => compiled.draw({
			values: Object.fromEntries(registry.params(kind).map((spec) => [spec.id, edit.values[spec.id] ?? neutralValue(spec, facts)])),
			grayscale: edit.grayscale,
			photo: { width, height },
			view,
			crop: { size: { width: w, height: h }, angle },
			airlight,
		})
		return { kind, facts, show }
	}
	/** Sizes the canvas; over its limit WebGL draws into a smaller buffer without an error. */
	const fits = ({ width, height }: Size) => {
		// Setting a canvas size clears the canvas, also to the same size.
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width
			canvas.height = height
		}
		return gl.drawingBufferWidth >= width && gl.drawingBufferHeight >= height
	}
	const tooLarge = ({ width, height }: Size) => new TextureTooLargeError(Math.max(width, height), Math.max(gl.drawingBufferWidth, gl.drawingBufferHeight))
	const paint = ({ settings, view, split, area }: NonNullable<typeof last>) => {
		const { kind, facts, show } = brush(view, settings.crop)
		if (!fits(area)) {
			throw tooLarge(area)
		}
		// WebGL counts the rows from the bottom; the viewport stays the whole view's, so every tile gets the pixels of one pass.
		gl.viewport(-area.left, area.top + area.height - view.canvas.height, view.canvas.width, view.canvas.height)
		show(settings)
		if (split !== null) {
			// The unedited picture overwrites the edit there, so it goes through the same stages.
			gl.enable(gl.SCISSOR_TEST)
			gl.scissor(split.left - area.left, area.top + area.height - split.top - split.height, split.width, split.height)
			show(beforeOf(settings, facts))
			gl.disable(gl.SCISSOR_TEST)
		}
		return { kind, size: area }
	}
	const read = ({ width, height }: Size) => {
		const bytes = new Uint8Array(width * height * RGBA_SIZE)
		gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
		return bytes
	}

	/** Whether the device still works on what came before the fence; a lost context has nothing left to do. */
	const isBusy = (fence: WebGLSync) => !isDisposed && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED

	canvas.addEventListener(CONTEXT_LOST, (event) => {
		// Without this the browser never restores the context.
		event.preventDefault()
		program = null
		pictures = null
	}, { signal: events.signal })
	canvas.addEventListener(CONTEXT_RESTORED, () => {
		if (source === null) {
			return
		}
		loadOrWait(source)
		if (last !== null && !gl.isContextLost()) {
			paint(last)
		}
	}, { signal: events.signal })

	return {
		accepts,
		isAway: () => gl.isContextLost(),
		setSource: (next) => {
			assertAlive()
			if (!accepts(next)) {
				throw new TextureTooLargeError(edgeOf(next), maxTexture)
			}
			loadOrWait(next)
			source = next
			last = null
		},
		draw: (settings, view, { split = null, area = wholeOf(view) } = {}) => {
			assertAlive()
			const start = clock()
			last = { settings, view, split, area }
			paint(last)
			// Reading a pixel waits until the picture is drawn.
			read({ width: 1, height: 1 })
			ms = clock() - start
		},
		tileOf: (size) => {
			assertAlive()
			let { width, height } = size
			while (!fits({ width, height })) {
				// A context that is away, or without memory, has no buffer.
				if (gl.drawingBufferWidth === 0 || gl.drawingBufferHeight === 0) {
					throw tooLarge({ width, height })
				}
				if (width >= height) {
					width = Math.ceil(width / 2)
				} else {
					height = Math.ceil(height / 2)
				}
			}
			return { width, height }
		},
		warmUp: async (settings, view) => {
			assertAlive()
			last = { settings, view, split: null, area: wholeOf(view) }
			paint(last)
			const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
			if (fence === null) {
				return
			}
			gl.flush()
			while (isBusy(fence)) {
				await nextFrame()
			}
			gl.deleteSync(fence)
		},
		readRgba: () => {
			assertAlive()
			if (last === null) {
				throw new Error('The renderer has drawn nothing yet.')
			}
			const { width, height } = last.area
			const bytes = read({ width, height })
			const rowSize = width * RGBA_SIZE
			const data = new Uint8ClampedArray(bytes.length)
			for (let row = 0; row < height; row += 1) {
				data.set(bytes.subarray(row * rowSize, (row + 1) * rowSize), (height - 1 - row) * rowSize)
			}
			return { width, height, data }
		},
		readPixels: () => {
			assertAlive()
			if (last === null) {
				throw new Error('The renderer has drawn nothing yet.')
			}
			// The browser may have cleared the canvas since the last draw.
			const { kind, size } = paint(last)
			return gridOf(kind, size, read(size))
		},
		sample: (maxEdge) => {
			assertAlive()
			if (last === null) {
				throw new Error('The renderer has drawn nothing yet.')
			}
			const { settings, view } = last
			const { show } = brush(view, settings.crop)
			const scale = Math.min(1, maxEdge / Math.max(view.canvas.width, view.canvas.height))
			const width = Math.max(1, Math.round(view.canvas.width * scale))
			const height = Math.max(1, Math.round(view.canvas.height * scale))
			const texture = createTexture(gl, SAMPLE_UNIT, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null))
			const target = gl.createFramebuffer()
			gl.bindFramebuffer(gl.FRAMEBUFFER, target)
			try {
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
				gl.viewport(0, 0, width, height)
				show(settings)
				return new Uint8ClampedArray(read({ width, height }).buffer)
			} finally {
				gl.bindFramebuffer(gl.FRAMEBUFFER, null)
				gl.deleteFramebuffer(target)
				gl.deleteTexture(texture)
			}
		},
		frameMs: () => {
			assertAlive()
			return ms
		},
		dispose: () => {
			isDisposed = true
			events.abort()
			free()
			program?.compiled.dispose()
			program = null
			releaseContext(gl)
		},
	}
}
