// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, InputKind, Rgb, Values } from '../logic/edit/schema.ts'
import type { Point, Size } from '../logic/loupe-zoom.ts'

import { GLSL_LUMA } from '../logic/edit/colour.ts'
import { HeadNotAvailableError, NEIGHBOUR_PREVIEW } from '../logic/edit/reference.ts'
import { createRegistry } from '../logic/edit/registry.ts'
import { EditingUnavailableError } from './webgl-support.ts'

/** The shader of one input kind: its stages in pipeline order, the settings it reads, and its text. */
export interface ProgramParts {
	readonly stages: readonly string[]
	readonly uniforms: readonly string[]
	readonly fragment: string
}

/** What one draw shows; lengths are pixels of the full oriented picture. */
export interface Frame {
	readonly values: Values
	readonly grayscale: boolean
	readonly photo: Size
	readonly view: { readonly centre: Point, readonly size: Size, readonly cropCentre: Point }
	readonly crop: { readonly size: Size, readonly angle: number }
	readonly airlight: Rgb
}

/** A compiled shader. */
export interface EditProgram {
	/** Draws the picture of texture unit 0 with the maps of unit 1. */
	draw(frame: Frame): void
	dispose(): void
}

const GAMMA: Adjustment['domain'] = 'gamma'
const GRAYSCALE = 'grayscale'
const RADIANS = Math.PI / 180

/** The linear light the shared stages start from, per kind. */
const HEADS: Readonly<Partial<Record<InputKind, string>>> = { rendered: 'toLinear(encoded)' }

/** One triangle over the whole canvas; it places each pixel on the photo and in the crop, y downwards. */
const VERTEX = `#version 300 es
precision highp float;
uniform vec2 u_photo;
uniform vec2 u_viewCentre;
uniform vec2 u_viewSize;
uniform vec2 u_cropCentre;
uniform vec2 u_cropSize;
uniform vec2 u_turn;
out vec2 v_place;
out vec2 v_frame;
void main() {
	vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	vec2 shown = u_viewCentre + vec2(corner.x - 0.5, 0.5 - corner.y) * u_viewSize;
	vec2 photo = vec2(u_turn.x * shown.x - u_turn.y * shown.y, u_turn.y * shown.x + u_turn.x * shown.y);
	v_place = photo / u_photo + 0.5;
	v_frame = (shown - u_cropCentre) / (u_cropSize / 2.0);
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

const PRELUDE = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_place;
in vec2 v_frame;
out vec4 result;
uniform sampler2D u_source;
uniform sampler2D u_maps;
uniform vec3 u_airlight;`

/** What a stage may use besides the settings; the names are those of the reference's PixelContext. */
const HELPERS = `
struct Ctx {
	float luminance;
	float neighbours;
	vec2 frame;
	bool grayscale;
	float blurSmall;
	float blurLarge;
	float darkChannel;
	vec3 airlight;
};
vec3 clip(vec3 c) {
	return clamp(c, 0.0, 1.0);
}
vec3 toLinear(vec3 c) {
	return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 toSrgb(vec3 linear) {
	vec3 c = clip(linear);
	return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float luminanceAt(vec2 place) {
	return dot(texture(u_source, place).rgb, ${GLSL_LUMA});
}
float neighboursAt(vec2 place) {
	vec2 size = vec2(textureSize(u_source, 0));
	vec2 reach = max(1.0, max(size.x, size.y) / ${NEIGHBOUR_PREVIEW}.0) / size;
	return (luminanceAt(place + vec2(reach.x, 0.0)) + luminanceAt(place - vec2(reach.x, 0.0))
		+ luminanceAt(place + vec2(0.0, reach.y)) + luminanceAt(place - vec2(0.0, reach.y))) / 4.0;
}`

/** The uniform of a setting; the prefix keeps `texture` apart from the GLSL function. */
const uniformOf = (id: string) => `u_${id}`

/** The calls of the stages, each in its domain, then the encoding; the same order of steps as the reference's. */
function callsOf(stages: readonly Adjustment[]): string {
	const lines: string[] = []
	let isEncoded = false
	for (const { id, domain } of stages) {
		const needsEncoded = domain === GAMMA
		if (needsEncoded !== isEncoded) {
			lines.push(`c = ${needsEncoded ? 'toSrgb' : 'toLinear'}(c);`)
			isEncoded = needsEncoded
		}
		lines.push(needsEncoded ? `c = clip(hc_${id}(c, x));` : `c = hc_${id}(c, x);`)
	}
	if (!isEncoded) {
		lines.push('c = toSrgb(c);')
	}
	return lines.join('\n\t')
}

/** The shader of an input kind, made from what is registered for it. */
export function buildProgram(adjustments: readonly Adjustment[], kind: InputKind): ProgramParts {
	const head = HEADS[kind]
	if (head === undefined) {
		throw new HeadNotAvailableError(kind)
	}
	const registry = createRegistry(adjustments)
	const stages = registry.ordered(kind)
	const params = registry.params(kind).map(({ id }) => id)
	const settings = params.map((id) => `float ${id} = ${uniformOf(id)};`).join(' ')
	// The number after #line tells a compile error which stage it is in; the inner block lets a stage reuse a setting's name.
	const functions = stages.map(({ id, glsl }, index) => `vec3 hc_${id}(vec3 c, Ctx x) { ${settings} {
#line 1 ${index + 1}
${glsl}
} }`)
	const fragment = [
		PRELUDE,
		...params.map((id) => `uniform float ${uniformOf(id)};`),
		`uniform bool ${uniformOf(GRAYSCALE)};`,
		HELPERS,
		...functions,
		`#line 1 0
void main() {
	if (any(lessThanEqual(v_place, vec2(0.0))) || any(greaterThanEqual(v_place, vec2(1.0)))) {
		result = vec4(0.0);
		return;
	}
	vec3 encoded = texture(u_source, v_place).rgb;
	vec4 maps = texture(u_maps, v_place);
	Ctx x = Ctx(dot(encoded, ${GLSL_LUMA}), neighboursAt(v_place), v_frame, ${uniformOf(GRAYSCALE)}, maps.r, maps.g, maps.b, u_airlight);
	vec3 c = ${head};
	${callsOf(stages)}
	result = vec4(c, 1.0);
}`,
	].join('\n')
	return { stages: stages.map(({ id }) => id), uniforms: [...params, GRAYSCALE], fragment }
}

/** What went wrong, with the stage the compiler's log points at. */
function faultIn(log: string, stages: readonly string[]): Error {
	const stage = stages[Number(/ERROR: (\d+):/.exec(log)?.[1] ?? 0) - 1]
	return new Error(`${stage === undefined ? 'The shader' : `The stage ${stage}`} does not compile: ${log}`)
}

/** Compiles a shader and links it; throws with the name of a stage that does not compile. */
export function compileProgram(gl: WebGL2RenderingContext, { stages, uniforms, fragment }: ProgramParts): EditProgram {
	const program = gl.createProgram()
	const shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const
	const compiled: WebGLShader[] = []
	try {
		for (const [type, source] of shaders) {
			const shader = gl.createShader(type)
			if (shader === null) {
				throw new EditingUnavailableError('the context is lost')
			}
			compiled.push(shader)
			gl.shaderSource(shader, source)
			gl.compileShader(shader)
			if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
				throw faultIn(gl.getShaderInfoLog(shader) ?? '', stages)
			}
			gl.attachShader(program, shader)
		}
		gl.linkProgram(program)
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			throw new Error(`The shader does not link: ${gl.getProgramInfoLog(program)}`)
		}
	} catch (error) {
		gl.deleteProgram(program)
		// A lost context fails every step, whatever the shader.
		throw gl.isContextLost() ? new EditingUnavailableError('the context is lost') : error
	} finally {
		compiled.forEach((shader) => gl.deleteShader(shader))
	}
	const at = (name: string) => gl.getUniformLocation(program, name)
	const settings = uniforms.filter((id) => id !== GRAYSCALE).map((id) => ({ id, location: at(uniformOf(id)) }))
	const fixed = {
		grayscale: at(uniformOf(GRAYSCALE)),
		source: at('u_source'),
		maps: at('u_maps'),
		airlight: at('u_airlight'),
		photo: at('u_photo'),
		viewCentre: at('u_viewCentre'),
		viewSize: at('u_viewSize'),
		cropCentre: at('u_cropCentre'),
		cropSize: at('u_cropSize'),
		turn: at('u_turn'),
	}
	return {
		draw: ({ values, grayscale, photo, view, crop, airlight }) => {
			gl.useProgram(program)
			for (const { id, location } of settings) {
				gl.uniform1f(location, values[id] ?? 0)
			}
			gl.uniform1i(fixed.grayscale, Number(grayscale))
			gl.uniform1i(fixed.source, 0)
			gl.uniform1i(fixed.maps, 1)
			gl.uniform3f(fixed.airlight, ...airlight)
			gl.uniform2f(fixed.photo, photo.width, photo.height)
			gl.uniform2f(fixed.viewCentre, view.centre.x, view.centre.y)
			gl.uniform2f(fixed.viewSize, view.size.width, view.size.height)
			gl.uniform2f(fixed.cropCentre, view.cropCentre.x, view.cropCentre.y)
			gl.uniform2f(fixed.cropSize, crop.size.width, crop.size.height)
			gl.uniform2f(fixed.turn, Math.cos(crop.angle * RADIANS), Math.sin(crop.angle * RADIANS))
			gl.drawArrays(gl.TRIANGLES, 0, 3)
		},
		dispose: () => gl.deleteProgram(program),
	}
}
