// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Size } from '../loupe-zoom.ts'
import type { Crop, EditSettings, InputKind, SourceFacts } from './schema.ts'

import { realOf, XMP_FALSE, XMP_TRUE } from '../xmp/fields.ts'
import { AS_SHOT, AS_SHOT_NOTE, BALANCE_NAMES, CRS, CUSTOM, nameOf, readValues, valueProperties, VIGNETTE_COMPANIONS, WHITE_BALANCE } from './crs-values.ts'
import { fit, fromFractions, toFractions } from './geometry.ts'
import { PARAMS, RAW } from './schema.ts'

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

const GRAYSCALE = 'crs:ConvertToGrayscale'
/** The flag beside every written edit. */
export const HAS_SETTINGS = 'crs:HasSettings'
const HAS_CROP = 'crs:HasCrop'
const VERSION_NAME = 'crs:Version'
const PROCESS_VERSION_NAME = 'crs:ProcessVersion'
const NOISE_REDUCTION = 'crs:LuminanceSmoothing'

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

/** What honeycomb renders on a RAW only; on a rendered picture it is another program's. */
const RAW_ONLY: ReadonlySet<string> = new Set([NOISE_REDUCTION, ...BALANCE_NAMES, ...Object.values(AS_SHOT_NOTE)])

/** What a save writes beside its settings, to say that there are any and how to read them. */
export const SETTINGS_MARKS: ReadonlySet<string> = new Set([VERSION_NAME, PROCESS_VERSION_NAME, HAS_SETTINGS])

/** Properties about the settings, which are no setting. */
const BOOKKEEPING: ReadonlySet<string> = new Set([...SETTINGS_MARKS, HAS_CROP, 'crs:AlreadyApplied', 'crs:RawFileName'])

/** Reads the edit of a picture; `size` is the photo the crop's corners are fractions of. */
export function readEdit(props: ReadonlyMap<string, string>, size: Size, source: SourceFacts): EditRead {
	const invalid: string[] = []
	return {
		settings: {
			values: readValues(props, source, invalid),
			grayscale: readFlag(props, GRAYSCALE, invalid),
			crop: readCrop(props, size, invalid),
		},
		foreign: [...props].filter(([name, text]) => (isForeign(name, source.kind) || isOtherCompanion(name, text)) && !isToolDefault(name, text, props)).map(([name]) => name),
		invalid,
	}
}

/** What a save sets, and with null removes; `present` holds the names the sidecar has, `foreign` and `size` are as for `readEdit`. */
export function writeEdit(settings: EditSettings, size: Size, source: SourceFacts, present: ReadonlySet<string>, foreign: readonly string[] = []): ReadonlyMap<string, string | null> {
	const set = new Map([...valueProperties(settings.values, source), ...cropProperties(settings.crop, size)])
	if (settings.grayscale) {
		set.set(GRAYSCALE, XMP_TRUE)
	}
	const kept = [...undecidedBalance(source, set.has(WHITE_BALANCE)), ...foreign]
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
	} else if ([...present].some((name) => isForeign(name, source.kind) || kept.includes(name))) {
		write.delete(HAS_SETTINGS)
	}
	kept.forEach((name) => write.delete(name))
	return write
}

/** The white balance properties a save leaves alone: with unknown as-shot values the note, and values at the stand-in may be a custom choice. */
function undecidedBalance(source: SourceFacts, isMoved: boolean): readonly string[] {
	if (source.kind !== RAW || source.asShot !== undefined) {
		return []
	}
	return [...Object.values(AS_SHOT_NOTE), ...(isMoved ? [] : BALANCE_NAMES)]
}

/** Whether honeycomb changes the property on a picture of this kind. */
function isOwn(name: string, kind: InputKind): boolean {
	return EDIT_PROPERTIES.has(name) && (kind === RAW || !RAW_ONLY.has(name))
}

/** Whether a vignette companion states another value than the one honeycomb writes. */
function isOtherCompanion(name: string, text: string): boolean {
	const own = VIGNETTE_COMPANIONS.get(name)
	return own !== undefined && realOf(text) !== Number(own)
}

/** Whether a property is a setting honeycomb leaves alone. */
function isForeign(name: string, kind: InputKind): boolean {
	return name.startsWith(CRS) && !isOwn(name, kind) && !BOOKKEEPING.has(name)
}

/** Whether a setting states nothing of its own: a tool's default, a white balance As Shot, or "Custom" without numbers. */
function isToolDefault(name: string, text: string, props: ReadonlyMap<string, string>): boolean {
	if (BALANCE_NAMES.includes(name)) {
		const mode = props.get(WHITE_BALANCE)?.trim()
		return mode === AS_SHOT || (mode === CUSTOM && BALANCE_NAMES.every((each) => each === WHITE_BALANCE || !props.has(each)))
	}
	return TOOL_DEFAULTS.has(name) && realOf(text) === TOOL_DEFAULTS.get(name)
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
