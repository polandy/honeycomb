// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ParamSpec, SourceFacts, Values } from './schema.ts'

import { realOf } from '../xmp/fields.ts'
import { clampValue, neutralValue, paramsOf, PROFILE_ID, RAW, TEMPERATURE_ID, TINT_ID, VIGNETTE_ID } from './schema.ts'

/** The prefix of the Camera Raw settings in a property name. */
export const CRS = 'crs:'
/** The name of a RAW picture's white balance. */
export const WHITE_BALANCE = 'crs:WhiteBalance'
/** The white balance name that changes nothing. */
export const AS_SHOT = 'As Shot'
/** The white balance name of values of one's own, which alone states nothing. */
export const CUSTOM = 'Custom'

/** The as-shot note beside a custom white balance, by parameter id. */
export const AS_SHOT_NOTE: Readonly<Record<string, string>> = { [TEMPERATURE_ID]: 'honeycomb:AsShotTemperature', [TINT_ID]: 'honeycomb:AsShotTint' }

/** The absolute white balance itself, which is written whole. */
export const BALANCE_NAMES = [WHITE_BALANCE, 'crs:Temperature', 'crs:Tint']

/** The names of the profile's values, in order. */
const PROFILES = ['Standard', 'Neutral', 'Vivid']

/** What a reader needs beside Amount, Midpoint and Feather to draw the same vignette. */
export const VIGNETTE_COMPANIONS: ReadonlyMap<string, string> = new Map([
	['crs:PostCropVignetteStyle', '1'],
	['crs:PostCropVignetteRoundness', '0'],
	['crs:PostCropVignetteHighlightContrast', '0'],
])

/** The prefixed property name of a parameter. */
export function nameOf(spec: ParamSpec): string {
	return spec.crs.includes(':') ? spec.crs : `${CRS}${spec.crs}`
}

/** Every value of the picture's kind, with the neutral one where the sidecar has none to apply. */
export function readValues(props: ReadonlyMap<string, string>, source: SourceFacts, invalid: string[]): Values {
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
export function valueProperties(values: Values, source: SourceFacts): ReadonlyMap<string, string> {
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
