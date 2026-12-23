// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { Crop, EditSettings, InputKind, ParamSpec, SourceFacts, Values } from './schema.ts'

import { realOf, XMP_FALSE, XMP_TRUE } from '../xmp/fields.ts'
import { fit, fromFractions, toFractions } from './geometry.ts'
import { clampValue, neutralValue, PARAMS, paramsOf, PROFILE_ID, RAW, TEMPERATURE_ID, TINT_ID, VIGNETTE_ID } from './schema.ts'

type Fractions = ReturnType<typeof toFractions>

/** An edit read from a sidecar; `foreign` and `invalid` hold property names. */
export interface EditRead {
	readonly settings: EditSettings
	/** Settings of another program that honeycomb does not render. */
	readonly foreign: readonly string[]
	/** Properties of honeycomb whose text is unreadable; they count as absent. */
	readonly invalid: readonly string[]
}

/** The process version written into a sidecar that has none; see `docs/dev/06-xmp-interop.md`. */
export const PROCESS_VERSION = '15.4'
const VERSION = '17.0'

const CRS = 'crs:'
const GRAYSCALE = 'crs:ConvertToGrayscale'
const HAS_SETTINGS = 'crs:HasSettings'
const HAS_CROP = 'crs:HasCrop'
const VERSION_NAME = 'crs:Version'
const PROCESS_VERSION_NAME = 'crs:ProcessVersion'
const NOISE_REDUCTION = 'crs:LuminanceSmoothing'
const WHITE_BALANCE = 'crs:WhiteBalance'
const AS_SHOT = 'As Shot'
const CUSTOM = 'Custom'

/** The as-shot note beside a custom white balance, by parameter id. */
const AS_SHOT_NOTE: Readonly<Record<string, string>> = { [TEMPERATURE_ID]: 'honeycomb:AsShotTemperature', [TINT_ID]: 'honeycomb:AsShotTint' }

/** The names of the profile's values, in order. */
const PROFILES = ['Standard', 'Neutral', 'Vivid']

/** What a reader needs beside Amount, Midpoint and Feather to draw the same vignette. */
const VIGNETTE_COMPANIONS: ReadonlyMap<string, string> = new Map([
	['crs:PostCropVignetteStyle', '1'],
	['crs:PostCropVignetteRoundness', '0'],
	['crs:PostCropVignetteHighlightContrast', '0'],
])

/** The property of each part of a crop. */
const CROP_NAMES: Readonly<Record<keyof Fractions, string>> = {
	left: 'crs:CropLeft',
	top: 'crs:CropTop',
	right: 'crs:CropRight',
	bottom: 'crs:CropBottom',
	angle: 'crs:CropAngle',
}
const WHOLE: Fractions = { left: 0, top: 0, right: 1, bottom: 1, angle: 0 }
const MAX_ANGLE = 45
const ANGLE_STEPS_PER_DEGREE = 10
const FRACTION_DIGITS = 6
/** How far rounded corners may put a valid frame off the photo. */
const ROUNDING = 1e-5

/** Every property honeycomb owns, for both input kinds. */
export const EDIT_PROPERTIES: ReadonlySet<string> = new Set([
	...PARAMS.map(nameOf),
	...VIGNETTE_COMPANIONS.keys(),
	GRAYSCALE,
	HAS_CROP,
	...Object.values(CROP_NAMES),
	WHITE_BALANCE,
	...Object.values(AS_SHOT_NOTE),
	HAS_SETTINGS,
])

/** What other tools write without a user's choice; at this value a setting is not foreign. */
export const TOOL_DEFAULTS: ReadonlyMap<string, number> = new Map([['crs:Sharpness', 40], [NOISE_REDUCTION, 0], ['crs:ColorNoiseReduction', 25]])

/** Properties about the settings, which are no setting. */
const BOOKKEEPING: ReadonlySet<string> = new Set([VERSION_NAME, PROCESS_VERSION_NAME, HAS_SETTINGS, HAS_CROP, 'crs:AlreadyApplied', 'crs:RawFileName'])

/** Reads the edit of a picture; `size` is the photo the crop's corners are fractions of. */
export function readEdit(props: ReadonlyMap<string, string>, size: Size, source: SourceFacts): EditRead {
	const invalid: string[] = []
	return {
		settings: {
			values: readValues(props, source, invalid),
			grayscale: readFlag(props, GRAYSCALE, invalid),
			crop: readCrop(props, size, invalid),
		},
		foreign: [...props].filter(([name, text]) => isForeign(name, source.kind) && !isToolDefault(name, text)).map(([name]) => name),
		invalid,
	}
}

/** What a save sets, and with null removes; `present` holds the names the sidecar has, `size` is as for `readEdit`. */
export function writeEdit(settings: EditSettings, size: Size, source: SourceFacts, present: ReadonlySet<string>): ReadonlyMap<string, string | null> {
	const set = new Map([...valueProperties(settings.values, source), ...cropProperties(settings.crop, size)])
	if (settings.grayscale) {
		set.set(GRAYSCALE, XMP_TRUE)
	}
	const write = new Map<string, string | null>([...EDIT_PROPERTIES]
		.filter((name) => isOwn(name, source.kind))
		.map((name) => [name, set.get(name) ?? null]))
	if (set.size > 0) {
		write.set(HAS_SETTINGS, XMP_TRUE)
		for (const [name, version] of [[PROCESS_VERSION_NAME, PROCESS_VERSION], [VERSION_NAME, VERSION]] as const) {
			if (!present.has(name)) {
				write.set(name, version)
			}
		}
	} else if ([...present].some((name) => isForeign(name, source.kind))) {
		write.delete(HAS_SETTINGS)
	}
	if (set.has(WHITE_BALANCE) && source.asShot === undefined) {
		// A note already there stays true while the as-shot values are not known.
		Object.values(AS_SHOT_NOTE).forEach((name) => write.delete(name))
	}
	return write
}

/** The prefixed property name of a parameter. */
function nameOf(spec: ParamSpec): string {
	return spec.crs.includes(':') ? spec.crs : `${CRS}${spec.crs}`
}

/** Whether honeycomb changes the property on a picture of this kind; noise reduction is rendered on a RAW only. */
function isOwn(name: string, kind: InputKind): boolean {
	return EDIT_PROPERTIES.has(name) && (name !== NOISE_REDUCTION || kind === RAW)
}

/** Whether a property is a setting honeycomb leaves alone. */
function isForeign(name: string, kind: InputKind): boolean {
	return name.startsWith(CRS) && !isOwn(name, kind) && !BOOKKEEPING.has(name)
}

/** Whether a setting stands at the value another tool writes unasked. */
function isToolDefault(name: string, text: string): boolean {
	return TOOL_DEFAULTS.has(name) && realOf(text) === TOOL_DEFAULTS.get(name)
}

/** Every value of the picture's kind, with the neutral one where the sidecar has none to apply. */
function readValues(props: ReadonlyMap<string, string>, source: SourceFacts, invalid: string[]): Values {
	const asShot = props.get(WHITE_BALANCE)?.trim() === AS_SHOT
	const read = new Map<string, number>()
	for (const spec of paramsOf(source.kind)) {
		const name = nameOf(spec)
		const text = props.get(name)
		if (text === undefined || (asShot && spec.id in AS_SHOT_NOTE)) {
			continue
		}
		const value = spec.id === PROFILE_ID ? profileOf(text) : clampValue(spec, realOf(text))
		if (value === undefined) {
			invalid.push(name)
		} else {
			read.set(spec.id, value)
		}
	}
	const hasBalance = Object.keys(AS_SHOT_NOTE).some((id) => read.has(id))
	if (source.kind === RAW && props.has(WHITE_BALANCE) && !asShot && !hasBalance) {
		invalid.push(WHITE_BALANCE)
	}
	const hasVignette = (read.get(VIGNETTE_ID) ?? 0) !== 0
	return Object.fromEntries(paramsOf(source.kind).map((spec) => {
		const counts = spec.parent !== VIGNETTE_ID || hasVignette
		return [spec.id, (counts ? read.get(spec.id) : undefined) ?? neutralValue(spec, source)]
	}))
}

/** The value of a profile's name. */
function profileOf(text: string): number | undefined {
	const index = PROFILES.indexOf(text.trim())
	return index < 0 ? undefined : index
}

/** The properties of the values away from neutral, with those a reader needs beside them. */
function valueProperties(values: Values, source: SourceFacts): ReadonlyMap<string, string> {
	const set = new Map<string, string>()
	const balance: [string, string][] = []
	const vignette: [string, string][] = []
	for (const spec of paramsOf(source.kind)) {
		const unedited = neutralValue(spec, source)
		const value = clampValue(spec, values[spec.id]) ?? unedited
		const name = nameOf(spec)
		const text = spec.id === PROFILE_ID ? PROFILES[value]! : numberText(spec, value)
		if (value !== unedited) {
			set.set(name, text)
		}
		const note = AS_SHOT_NOTE[spec.id]
		if (note !== undefined) {
			balance.push([name, text], [note, numberText(spec, unedited)])
		}
		if (spec.id === VIGNETTE_ID || spec.parent === VIGNETTE_ID) {
			vignette.push([name, text])
		}
	}
	if (balance.some(([name]) => set.has(name))) {
		[[WHITE_BALANCE, CUSTOM] as const, ...balance].forEach(([name, text]) => set.set(name, text))
	}
	if (set.has('crs:PostCropVignetteAmount')) {
		[...vignette, ...VIGNETTE_COMPANIONS].forEach(([name, text]) => set.set(name, text))
	} else {
		vignette.forEach(([name]) => set.delete(name))
	}
	return set
}

/** A number as the reference editor writes it. */
function numberText(spec: ParamSpec, value: number): string {
	return `${spec.signed && value > 0 ? '+' : ''}${value.toFixed(spec.digits)}`
}

/** A flag of the sidecar; false when it is absent or unreadable. */
function readFlag(props: ReadonlyMap<string, string>, name: string, invalid: string[]): boolean {
	const text = props.get(name)?.trim().toLowerCase()
	if (text !== undefined && text !== XMP_TRUE.toLowerCase() && text !== XMP_FALSE.toLowerCase()) {
		invalid.push(name)
	}
	return text === XMP_TRUE.toLowerCase()
}

/** The crop of the sidecar on the photo, or null for none. */
function readCrop(props: ReadonlyMap<string, string>, size: Size, invalid: string[]): Crop | null {
	if (!readFlag(props, HAS_CROP, invalid)) {
		return null
	}
	const part = (name: string, fallback: number, min: number, max: number): number => {
		const text = props.get(name)
		const value = realOf(text)
		if (text !== undefined && (value === null || !Number.isFinite(value))) {
			invalid.push(name)
			return fallback
		}
		return Math.min(max, Math.max(min, value ?? fallback))
	}
	const crop = cropOf({
		left: part(CROP_NAMES.left, WHOLE.left, 0, 1),
		top: part(CROP_NAMES.top, WHOLE.top, 0, 1),
		right: part(CROP_NAMES.right, WHOLE.right, 0, 1),
		bottom: part(CROP_NAMES.bottom, WHOLE.bottom, 0, 1),
		angle: part(CROP_NAMES.angle, WHOLE.angle, -MAX_ANGLE, MAX_ANGLE),
	}, size)
	if (isEmpty(crop)) {
		invalid.push(HAS_CROP)
		return null
	}
	return isWhole(cornersOf(crop, size)) ? null : onPhoto(crop, size)
}

/** The properties of a crop, none when it keeps the whole photo. */
function cropProperties(crop: Crop | null, size: Size): ReadonlyMap<string, string> {
	if (crop === null || isEmpty(crop)) {
		return new Map()
	}
	const corners = cornersOf({ ...crop, angle: snapAngle(crop.angle) }, size)
	if (isWhole(corners)) {
		return new Map()
	}
	return new Map([
		[HAS_CROP, XMP_TRUE],
		[CROP_NAMES.left, String(corners.left)],
		[CROP_NAMES.top, String(corners.top)],
		[CROP_NAMES.right, String(corners.right)],
		[CROP_NAMES.bottom, String(corners.bottom)],
		[CROP_NAMES.angle, String(corners.angle)],
	])
}

/** The frame of the sidecar's corners in its own shape, turned by the angle as honeycomb steps it. */
function cropOf(corners: Fractions, size: Size): Crop {
	return { ...fromFractions(corners, size), angle: snapAngle(corners.angle) }
}

/** The corners of a crop as the sidecar holds them: of the turned frame, rounded; a positive angle turns the photo counter-clockwise. */
function cornersOf(crop: Crop, size: Size): Fractions {
	const corners = toFractions(crop, size)
	const rounded = (side: number): number => Number(Math.min(1, Math.max(0, side)).toFixed(FRACTION_DIGITS))
	return { left: rounded(corners.left), top: rounded(corners.top), right: rounded(corners.right), bottom: rounded(corners.bottom), angle: corners.angle }
}

/** An angle on honeycomb's steps, within its range. */
function snapAngle(angle: number): number {
	return Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, Math.round(angle * ANGLE_STEPS_PER_DEGREE) / ANGLE_STEPS_PER_DEGREE)) + 0
}

/** Whether the frame holds nothing. */
function isEmpty(crop: Crop): boolean {
	return crop.w <= 0 || crop.h <= 0
}

/** Whether the corners are the photo's own. */
function isWhole(corners: Fractions): boolean {
	return corners.angle === 0 && distance(corners, WHOLE) === 0
}

/** The crop shrunk onto the photo; one off it only by rounding stays, so its corners are written back unchanged. */
function onPhoto(crop: Crop, size: Size): Crop {
	const fitted = fit(crop, size)
	return distance(toFractions(crop, size), toFractions(fitted, size)) < ROUNDING ? crop : fitted
}

/** The furthest any side of one frame is from the other's. */
function distance(a: Fractions, b: Fractions): number {
	return Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.right - b.right), Math.abs(a.bottom - b.bottom))
}
