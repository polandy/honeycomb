// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point } from '../loupe-zoom.ts'

/** What a picture is edited from: its rendered file, or the sensor data of its RAW. */
export type InputKind = 'rendered' | 'raw'

/** A white balance as temperature in Kelvin and tint. */
export interface WhiteBalance {
	readonly temperature: number
	readonly tint: number
}

/** What the model needs to know about a picture's source; no pixels. */
export interface SourceFacts {
	readonly kind: InputKind
	readonly asShot?: WhiteBalance
}

/** One slider or toggle: its crs property, range and neutral value. */
export interface ParamSpec {
	readonly id: string
	/** The property name in the `crs:` namespace, or prefixed where it is another one. */
	readonly crs: string
	readonly label: string
	readonly min: number
	readonly max: number
	readonly step: number
	readonly neutral: number
	/** Decimals when written and shown. */
	readonly digits: number
	/** Written with a leading '+'. */
	readonly signed: boolean
	/** A sub-slider shown under this other one. */
	readonly parent?: string
	/** The kinds this parameter exists for; absent means both. */
	readonly inputs?: readonly InputKind[]
	/** The neutral value where it differs per kind. */
	readonly neutralFor?: (kind: InputKind, source: SourceFacts) => number
}

/** The crop in pixels of the oriented photo relative to its centre, plus the angle in degrees. */
export interface Crop {
	readonly cx: number
	readonly cy: number
	readonly w: number
	readonly h: number
	readonly angle: number
}

/** The edit of one picture. Missing ids are neutral; a crop of null means no crop. */
export interface EditSettings {
	readonly values: Readonly<Record<string, number>>
	readonly grayscale: boolean
	readonly crop: Crop | null
}

/** The panel group of an adjustment. */
export type GroupId = 'light' | 'colour' | 'effects' | 'detail'

type AuxMap = 'blurSmall' | 'blurLarge' | 'darkChannel' | 'airlight'

/** Red, green and blue of one pixel. */
export type Rgb = readonly [number, number, number]

/** The settings of an edit by parameter id. */
export type Values = Readonly<Record<string, number>>

/** Where a pixel sits, and what the blurred maps hold there. */
export interface PixelContext {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
	/** Black and white is on; absent means off. */
	readonly grayscale?: boolean
	/** The luminance of the encoded source pixel, before every stage. */
	readonly luminance?: number
	/** The mean of that luminance over the four source neighbours. */
	readonly neighbours?: number
	/** The place in the crop: 0 at its centre, -1 and 1 at its edges. */
	readonly frame?: Point
	readonly aux: Readonly<Partial<Record<AuxMap, number | Rgb>>>
}

/** One stage of the pipeline. */
export interface Adjustment {
	readonly id: string
	readonly group: GroupId
	/** 'scene' stages run in the RAW head, before the profile's curve. */
	readonly domain: 'scene' | 'linear' | 'gamma'
	readonly inputs: readonly InputKind[]
	readonly params: readonly ParamSpec[]
	readonly needs: readonly AuxMap[]
	/** GLSL body of `vec3 hc_<id>(vec3 c, Ctx x)`; reads its uniforms by param id. */
	readonly glsl: string
	/** The same formula on one pixel; the truth the shader is tested against. */
	reference(rgb: Rgb, values: Values, ctx: PixelContext): Rgb
	/** Extra properties a reader needs when this adjustment is active. */
	companions?(values: Values): ReadonlyMap<string, string>
}

const DAYLIGHT: WhiteBalance = { temperature: 5500, tint: 0 }
const RAW_SHARPENING = 40
/** A picture developed from its RAW. */
export const RAW: InputKind = 'raw'
/** The Exposure slider and its stage. */
export const EXPOSURE_ID = 'exposure'
/** The Contrast slider and its stage. */
export const CONTRAST_ID = 'contrast'
/** The tone sliders of the Highlights and Shadows stage, and of the Whites and Blacks stage. */
export const HIGHLIGHTS_ID = 'highlights'
export const SHADOWS_ID = 'shadows'
export const WHITES_ID = 'whites'
export const BLACKS_ID = 'blacks'
/** The white balance increments of a rendered picture. */
export const INCREMENTAL_TEMPERATURE_ID = 'incrementalTemperature'
export const INCREMENTAL_TINT_ID = 'incrementalTint'
/** The sliders of the Vibrance and Saturation stage. */
export const VIBRANCE_ID = 'vibrance'
export const SATURATION_ID = 'saturation'
/** The local contrast sliders, small and large. */
export const TEXTURE_ID = 'texture'
export const CLARITY_ID = 'clarity'
/** The Dehaze slider and its stage. */
export const DEHAZE_ID = 'dehaze'
/** The Sharpening slider. */
export const SHARPENING_ID = 'sharpening'
/** The absolute white balance of a RAW picture, two parameters set together. */
export const TEMPERATURE_ID = 'temperature'
export const TINT_ID = 'tint'
/** The Noise reduction slider of a RAW picture. */
export const NOISE_REDUCTION_ID = 'noiseReduction'
/** The base look of a RAW picture, written by name. */
export const PROFILE_ID = 'profile'
/** The Vignette slider, parent of Midpoint and Feather. */
export const VIGNETTE_ID = 'vignette'
/** Midpoint and Feather at rest. */
export const VIGNETTE_REST = 50
const RAW_ONLY: readonly InputKind[] = [RAW]
const RENDERED_ONLY: readonly InputKind[] = ['rendered']

/** A signed slider from −100 to +100. */
function balanced(id: string, crs: string, label: string): ParamSpec {
	return { id, crs, label, min: -100, max: 100, step: 1, neutral: 0, digits: 0, signed: true }
}

/** An unsigned slider from 0. */
function amount(id: string, crs: string, label: string, max: number, neutralValue: number): ParamSpec {
	return { id, crs, label, min: 0, max, step: 1, neutral: neutralValue, digits: 0, signed: false }
}

/** Every setting of an edit that is a number; black and white and the crop are fields of EditSettings. */
export const PARAMS: readonly ParamSpec[] = [
	{ ...balanced(EXPOSURE_ID, 'Exposure2012', 'Exposure'), min: -5, max: 5, step: 0.05, digits: 2 },
	balanced(CONTRAST_ID, 'Contrast2012', 'Contrast'),
	balanced(HIGHLIGHTS_ID, 'Highlights2012', 'Highlights'),
	balanced(SHADOWS_ID, 'Shadows2012', 'Shadows'),
	balanced(WHITES_ID, 'Whites2012', 'Whites'),
	balanced(BLACKS_ID, 'Blacks2012', 'Blacks'),
	{ ...balanced(INCREMENTAL_TEMPERATURE_ID, 'IncrementalTemperature', 'Temp'), inputs: RENDERED_ONLY },
	{ ...balanced(INCREMENTAL_TINT_ID, 'IncrementalTint', 'Tint'), inputs: RENDERED_ONLY },
	{
		...amount(TEMPERATURE_ID, 'Temperature', 'Temp', 50000, DAYLIGHT.temperature),
		min: 2000,
		step: 50,
		inputs: RAW_ONLY,
		neutralFor: (_kind, source) => source.asShot?.temperature ?? DAYLIGHT.temperature,
	},
	{
		...balanced(TINT_ID, 'Tint', 'Tint'),
		min: -150,
		max: 150,
		inputs: RAW_ONLY,
		neutralFor: (_kind, source) => source.asShot?.tint ?? DAYLIGHT.tint,
	},
	// 0 Standard, 1 Neutral, 2 Vivid.
	{ ...amount(PROFILE_ID, 'honeycomb:Profile', 'Profile', 2, 0), inputs: RAW_ONLY },
	balanced(VIBRANCE_ID, 'Vibrance', 'Vibrance'),
	balanced(SATURATION_ID, 'Saturation', 'Saturation'),
	balanced(TEXTURE_ID, 'Texture', 'Texture'),
	balanced(CLARITY_ID, 'Clarity2012', 'Clarity'),
	balanced(DEHAZE_ID, 'Dehaze', 'Dehaze'),
	balanced(VIGNETTE_ID, 'PostCropVignetteAmount', 'Vignette'),
	{ ...amount('vignetteMidpoint', 'PostCropVignetteMidpoint', 'Midpoint', 100, VIGNETTE_REST), parent: VIGNETTE_ID },
	{ ...amount('vignetteFeather', 'PostCropVignetteFeather', 'Feather', 100, VIGNETTE_REST), parent: VIGNETTE_ID },
	{ ...amount(SHARPENING_ID, 'Sharpness', 'Sharpening', 150, 0), neutralFor: (kind) => kind === RAW ? RAW_SHARPENING : 0 },
	{ ...amount(NOISE_REDUCTION_ID, 'LuminanceSmoothing', 'Noise reduction', 100, 0), inputs: RAW_ONLY },
]

/** The parameters that exist for a kind. */
export function paramsOf(kind: InputKind): readonly ParamSpec[] {
	return PARAMS.filter((spec) => spec.inputs?.includes(kind) ?? true)
}

/** The value of a parameter that changes nothing for this picture, as it would be read back. */
export function neutralValue(spec: ParamSpec, source: SourceFacts): number {
	// An as-shot value is off the steps, and may be outside the range.
	return clampValue(spec, spec.neutralFor?.(source.kind, source) ?? spec.neutral) ?? spec.neutral
}

/** The unedited settings of a picture. */
export function neutral(source: SourceFacts): EditSettings {
	const values = Object.fromEntries(paramsOf(source.kind).map((spec) => [spec.id, neutralValue(spec, source)]))
	return { values, grayscale: false, crop: null }
}

/** A read value within the range and on a step; undefined when it is not a number. */
export function clampValue(spec: ParamSpec, value: unknown): number | undefined {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return undefined
	}
	const clamped = Math.min(spec.max, Math.max(spec.min, value))
	const snapped = spec.min + Math.round((clamped - spec.min) / spec.step) * spec.step
	// Adding 0 turns -0 into 0.
	return Number(snapped.toFixed(spec.digits)) + 0
}

/** Whether two crops are the same rectangle at the same angle. */
function equalCrops(a: Crop | null, b: Crop | null): boolean {
	if (a === null || b === null) {
		return a === b
	}
	return a.cx === b.cx && a.cy === b.cy && a.w === b.w && a.h === b.h && a.angle === b.angle
}

/** Whether two edits of a picture look the same; a missing value counts as neutral. */
export function equalSettings(a: EditSettings, b: EditSettings, source: SourceFacts): boolean {
	return a.grayscale === b.grayscale
		&& equalCrops(a.crop, b.crop)
		&& paramsOf(source.kind).every((spec) => (a.values[spec.id] ?? neutralValue(spec, source)) === (b.values[spec.id] ?? neutralValue(spec, source)))
}

/** Whether the edit changes nothing on this picture. */
export function isNeutral(settings: EditSettings, source: SourceFacts): boolean {
	return equalSettings(settings, neutral(source), source)
}
