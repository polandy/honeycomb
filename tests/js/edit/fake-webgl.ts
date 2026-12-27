// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** One picture handed to a texture. */
export interface Upload {
	readonly format: number
	readonly width: number | null
	readonly height: number | null
	readonly pixels: unknown
}

/** What the fake context recorded, and the events a test can cause. */
export interface FakeWebGl {
	readonly canvas: HTMLCanvasElement
	readonly textures: ReadonlySet<object>
	readonly programs: ReadonlySet<object>
	readonly shaders: ReadonlySet<object>
	readonly uploads: readonly Upload[]
	/** The value of each uniform when a picture was drawn, one map per draw. */
	readonly draws: readonly ReadonlyMap<string, readonly number[]>[]
	readonly viewports: readonly (readonly number[])[]
	/** Whether each draw went into a framebuffer and not onto the canvas. */
	readonly offscreen: readonly boolean[]
	readonly framebuffers: ReadonlySet<object>
	/** The area each draw was limited to, null for the whole canvas. */
	readonly scissors: readonly (readonly number[] | null)[]
	/** The width and height of each read of pixels, which waits for the device. */
	readonly reads: readonly (readonly [width: number, height: number])[]
	/** The fences not deleted yet. */
	readonly fences: ReadonlySet<object>
	/** The device has drawn everything it was given. */
	finish(): void
	/** Every uniform the compiled shaders declare. */
	declared(): readonly string[]
	/** Loses the context as a browser does; the event it sent is returned. */
	lose(): Event
	/** Loses the context before the browser has sent the event. */
	loseSilently(): void
	restore(): void
}

interface Shader {
	source: string
}

const RGBA_SIZE = 4

/** The uniforms a shader's text declares. */
function uniformsIn(source: string): string[] {
	return [...source.matchAll(/^uniform \w+ (\w+);/gm)].map((match) => match[1] ?? '')
}

/** The compiler's log for a shader holding the word: the source number and line the last #line before it gives. */
function logFor(source: string, broken: string): string {
	const before = source.slice(0, source.indexOf(broken))
	const [, number = '0'] = [...before.matchAll(/#line \d+ (\d+)/g)].at(-1) ?? []
	return `ERROR: ${number}:2: '${broken}' : undeclared identifier\n`
}

/** What goes wrong in the fake's compiler. */
export interface Faults {
	/** A shader that holds this text does not compile. */
	readonly broken?: string
	readonly failsToLink?: boolean
	/** How many times the context is lost while a shader compiles. */
	readonly lossesInCompile?: number
	/** The longest edge of a texture the device takes. */
	readonly maxTexture?: number
	/** The longest edge of the picture the device draws, whatever the canvas is set to. */
	readonly maxDrawing?: number
	/** The most pixels of that picture; a larger one keeps its shape, as in Chromium. */
	readonly maxDrawingArea?: number
}

/** A canvas with a WebGL2 context that draws nothing and records everything. */
export function fakeWebGl({ broken = 'no such word', failsToLink = false, lossesInCompile = 0, maxTexture = 8192, maxDrawing = Infinity, maxDrawingArea = Infinity }: Faults = {}): FakeWebGl {
	const canvas = document.createElement('canvas')
	const textures = new Set<object>()
	const programs = new Map<object, Shader[]>()
	const shaders = new Set<object>()
	const uploads: Upload[] = []
	const draws: Map<string, readonly number[]>[] = []
	const viewports: number[][] = []
	const offscreen: boolean[] = []
	const framebuffers = new Set<object>()
	const reads: (readonly [number, number])[] = []
	const fences = new Set<object>()
	let isFinished = false
	let target: object | null = null
	const scissors: (number[] | null)[] = []
	let area: number[] = []
	let isScissored = false
	const compiled: Shader[] = []
	const uniforms = new Map<string, readonly number[]>()
	let isLost = false
	let lossesLeft = lossesInCompile
	const sourceOf = (shader: object) => (shader as Shader).source
	const set = (location: { name: string } | null, ...values: number[]) => {
		if (location === null) {
			throw new Error('A uniform the shader does not declare was set.')
		}
		uniforms.set(location.name, values)
	}
	const create = (known: Set<object>, object: object) => {
		known.add(object)
		return object
	}
	const loseSilently = () => {
		isLost = true
		// The browser has freed everything the context held.
		textures.clear()
		programs.clear()
		shaders.clear()
		framebuffers.clear()
		fences.clear()
		target = null
	}
	/** An edge of the buffer the device draws into; the browser cuts it without an error. */
	const bufferEdge = (edge: number) => Math.min(maxDrawing, maxDrawingArea === Infinity ? Infinity : Math.floor(edge * Math.min(1, Math.sqrt(maxDrawingArea / (canvas.width * canvas.height)))))
	const gl: Partial<Record<keyof WebGL2RenderingContext, unknown>> = {
		TEXTURE_2D: 1,
		TEXTURE0: 100,
		TEXTURE_MIN_FILTER: 2,
		TEXTURE_MAG_FILTER: 3,
		TEXTURE_WRAP_S: 4,
		TEXTURE_WRAP_T: 5,
		LINEAR: 6,
		CLAMP_TO_EDGE: 7,
		RGBA8: 8,
		RGBA16F: 9,
		RGBA: 10,
		UNSIGNED_BYTE: 11,
		FLOAT: 12,
		VERTEX_SHADER: 13,
		FRAGMENT_SHADER: 14,
		COMPILE_STATUS: 15,
		LINK_STATUS: 16,
		TRIANGLES: 17,
		NONE: 0,
		UNPACK_FLIP_Y_WEBGL: 18,
		UNPACK_PREMULTIPLY_ALPHA_WEBGL: 19,
		UNPACK_COLORSPACE_CONVERSION_WEBGL: 20,
		MAX_TEXTURE_SIZE: 21,
		SCISSOR_TEST: 22,
		FRAMEBUFFER: 23,
		COLOR_ATTACHMENT0: 24,
		SYNC_GPU_COMMANDS_COMPLETE: 25,
		SYNC_STATUS: 26,
		SIGNALED: 27,
		UNSIGNALED: 28,
		get drawingBufferWidth() {
			return bufferEdge(canvas.width)
		},
		get drawingBufferHeight() {
			return bufferEdge(canvas.height)
		},
		enable: (capability: number) => void (isScissored ||= capability === 22),
		disable: (capability: number) => void (isScissored &&= capability !== 22),
		scissor: (...next: number[]) => void (area = next),
		getParameter: (name: number) => name === 21 ? maxTexture : null,
		getExtension: (name: string) => name === 'WEBGL_lose_context' ? { loseContext: loseSilently } : null,
		isContextLost: () => isLost,
		createTexture: () => create(textures, {}),
		deleteTexture: (texture: object) => textures.delete(texture),
		createFramebuffer: () => create(framebuffers, {}),
		bindFramebuffer: (_target: number, framebuffer: object | null) => void (target = framebuffer),
		framebufferTexture2D: () => {},
		deleteFramebuffer: (framebuffer: object) => framebuffers.delete(framebuffer),
		createShader: () => create(shaders, { source: '' }),
		deleteShader: (shader: object) => shaders.delete(shader),
		shaderSource: (shader: Shader, source: string) => {
			shader.source = source
		},
		compileShader: (shader: Shader) => {
			compiled.push(shader)
			if (lossesLeft > 0) {
				lossesLeft -= 1
				loseSilently()
			}
		},
		getShaderParameter: (shader: object) => !isLost && !sourceOf(shader).includes(broken),
		getShaderInfoLog: (shader: object) => logFor(sourceOf(shader), broken),
		createProgram: () => {
			const program = {}
			programs.set(program, [])
			return program
		},
		deleteProgram: (program: object) => programs.delete(program),
		attachShader: (program: object, shader: Shader) => programs.get(program)?.push(shader),
		linkProgram: () => {},
		getProgramParameter: () => !isLost && !failsToLink,
		getProgramInfoLog: () => 'too many varyings',
		getUniformLocation: (program: object, name: string) => programs.get(program)?.some(({ source }) => uniformsIn(source).includes(name)) ? { name } : null,
		useProgram: () => {},
		activeTexture: () => {},
		bindTexture: () => {},
		texParameteri: () => {},
		pixelStorei: () => {},
		texImage2D: (_target: number, _level: number, format: number, ...rest: unknown[]) => {
			const isSized = rest.length > 3
			uploads.push({
				format,
				width: isSized ? Number(rest[0]) : null,
				height: isSized ? Number(rest[1]) : null,
				pixels: rest.at(-1),
			})
		},
		uniform1f: set,
		uniform1i: set,
		uniform2f: set,
		uniform3f: set,
		// Adding 0 turns -0, which WebGL does not know, into 0.
		viewport: (...area: number[]) => viewports.push(area.map((value) => value + 0)),
		drawArrays: () => {
			draws.push(new Map(uniforms))
			scissors.push(isScissored ? area : null)
			offscreen.push(target !== null)
		},
		fenceSync: () => create(fences, {}),
		deleteSync: (fence: object) => fences.delete(fence),
		getSyncParameter: () => isFinished ? 27 : 28,
		flush: () => {},
		// Every byte of a row holds the row's number, counted from the bottom as WebGL does.
		readPixels: (_x: number, _y: number, width: number, height: number, _format: number, _type: number, out: Uint8Array) => {
			reads.push([width, height])
			out.set(Array.from({ length: width * height * RGBA_SIZE }, (_, index) => Math.floor(index / (width * RGBA_SIZE))))
		},
	}
	Object.assign(canvas, { getContext: (kind: string) => kind === 'webgl2' ? gl : null })
	return {
		canvas,
		textures,
		get programs() {
			return new Set(programs.keys())
		},
		shaders,
		uploads,
		draws,
		viewports,
		scissors,
		offscreen,
		framebuffers,
		reads,
		fences,
		finish: () => void (isFinished = true),
		declared: () => [...new Set(compiled.flatMap(({ source }) => uniformsIn(source)))],
		loseSilently,
		lose: () => {
			loseSilently()
			const event = new Event('webglcontextlost', { cancelable: true })
			canvas.dispatchEvent(event)
			return event
		},
		restore: () => {
			isLost = false
			uniforms.clear()
			canvas.dispatchEvent(new Event('webglcontextrestored'))
		},
	}
}
