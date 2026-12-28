// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, ParamSpec, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { clampValue, equalSettings, isNeutral, neutral, neutralValue, PARAMS, paramsOf } from '../../../../src/logic/edit/schema.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 5437, tint: 7 } }
const RAW_ONLY = ['temperature', 'tint', 'profile', 'noiseReduction']
const RENDERED_ONLY = ['incrementalTemperature', 'incrementalTint']

function param(id: string): ParamSpec {
	const found = PARAMS.find((spec) => spec.id === id)
	if (found === undefined) {
		throw new Error(`no parameter ${id}`)
	}
	return found
}

const withValues = (values: Record<string, number>): EditSettings => ({ values, grayscale: false, crop: null })
const CROP = { cx: 1, cy: 2, w: 30, h: 20, angle: 0.5 }

describe('the parameter table', () => {
	it.each([
		['exposure', 'Exposure2012', -5, 5, 0.05, 0],
		['contrast', 'Contrast2012', -100, 100, 1, 0],
		['highlights', 'Highlights2012', -100, 100, 1, 0],
		['shadows', 'Shadows2012', -100, 100, 1, 0],
		['whites', 'Whites2012', -100, 100, 1, 0],
		['blacks', 'Blacks2012', -100, 100, 1, 0],
		['incrementalTemperature', 'IncrementalTemperature', -100, 100, 1, 0],
		['incrementalTint', 'IncrementalTint', -100, 100, 1, 0],
		['temperature', 'Temperature', 2000, 50000, 50, 5500],
		['tint', 'Tint', -150, 150, 1, 0],
		['profile', 'honeycomb:Profile', 0, 2, 1, 0],
		['vibrance', 'Vibrance', -100, 100, 1, 0],
		['saturation', 'Saturation', -100, 100, 1, 0],
		['texture', 'Texture', -100, 100, 1, 0],
		['clarity', 'Clarity2012', -100, 100, 1, 0],
		['dehaze', 'Dehaze', -100, 100, 1, 0],
		['vignette', 'PostCropVignetteAmount', -100, 100, 1, 0],
		['vignetteMidpoint', 'PostCropVignetteMidpoint', 0, 100, 1, 50],
		['vignetteFeather', 'PostCropVignetteFeather', 0, 100, 1, 50],
		['sharpening', 'Sharpness', 0, 150, 1, 0],
		['noiseReduction', 'LuminanceSmoothing', 0, 100, 1, 0],
	])('%s is %s from %d to %d in steps of %d, neutral %d', (id, crs, min, max, step, neutralValue) => {
		expect(param(id)).toMatchObject({ crs, min, max, step, neutral: neutralValue })
	})

	it('writes two decimals for Exposure only and signs only the signed settings', () => {
		expect(PARAMS.filter((spec) => spec.digits !== 0).map((spec) => [spec.id, spec.digits])).toEqual([['exposure', 2]])
		expect(PARAMS.filter((spec) => !spec.signed).map((spec) => spec.id)).toEqual(['temperature', 'profile', 'vignetteMidpoint', 'vignetteFeather', 'sharpening', 'noiseReduction'])
	})

	it('shows Midpoint and Feather under Vignette', () => {
		expect(PARAMS.filter((spec) => spec.parent !== undefined).map((spec) => [spec.id, spec.parent])).toEqual([['vignetteMidpoint', 'vignette'], ['vignetteFeather', 'vignette']])
	})
})

describe('the parameters of a kind', () => {
	it('are the shared ones and those of that kind', () => {
		const ids = PARAMS.map((spec) => spec.id)

		expect(paramsOf('rendered').map((spec) => spec.id)).toEqual(ids.filter((id) => !RAW_ONLY.includes(id)))
		expect(paramsOf('raw').map((spec) => spec.id)).toEqual(ids.filter((id) => !RENDERED_ONLY.includes(id)))
	})

	it('have the neutral value of that kind, on the steps', () => {
		expect(neutralValue(param('sharpening'), RENDERED)).toBe(0)
		expect(neutralValue(param('sharpening'), RAW)).toBe(40)
		expect(neutralValue(param('temperature'), RAW)).toBe(5450)
	})
})

describe('clampValue', () => {
	it.each([
		['exposure', -5, -5],
		['exposure', -5.05, -5],
		['exposure', 5, 5],
		['exposure', 9, 5],
		['contrast', -101, -100],
		['contrast', 101, 100],
		['temperature', 100, 2000],
		['temperature', 99999, 50000],
	])('keeps %s %d within its range as %d', (id, value, expected) => {
		expect(clampValue(param(id), value)).toBe(expected)
	})

	it.each([
		['exposure', 0.67, 0.65],
		['exposure', 0.68, 0.7],
		['exposure', -1.23, -1.25],
		['contrast', 12.4, 12],
		['temperature', 5437, 5450],
	])('snaps %s %d to the step %d', (id, value, expected) => {
		expect(clampValue(param(id), value)).toBe(expected)
	})

	it('gives zero without a sign', () => {
		expect(Object.is(clampValue(param('exposure'), -0.01), 0)).toBe(true)
	})

	it.each([Number.NaN, Number.POSITIVE_INFINITY, '5', null, undefined])('treats %s as absent', (value) => {
		expect(clampValue(param('contrast'), value)).toBeUndefined()
	})
})

describe('neutral', () => {
	it.each([RENDERED, RAW])('is neutral for the $kind kind', (source) => {
		expect(isNeutral(neutral(source), source)).toBe(true)
		expect(neutral(source)).toMatchObject({ grayscale: false, crop: null })
	})

	it('leaves the RAW parameters out of a rendered picture and the increments out of a RAW', () => {
		const rendered = Object.keys(neutral(RENDERED).values)
		const raw = Object.keys(neutral(RAW).values)

		expect(rendered).toEqual(expect.arrayContaining(RENDERED_ONLY))
		expect(rendered.filter((id) => RAW_ONLY.includes(id))).toEqual([])
		expect(raw).toEqual(expect.arrayContaining(RAW_ONLY))
		expect(raw.filter((id) => RENDERED_ONLY.includes(id))).toEqual([])
	})

	it('starts Sharpening at 0 for a rendered picture and 40 for a RAW', () => {
		expect(neutral(RENDERED).values.sharpening).toBe(0)
		expect(neutral(RAW).values.sharpening).toBe(40)
	})

	it.each([
		[{ temperature: 5437, tint: 7.4 }, { temperature: 5450, tint: 7 }],
		[{ temperature: 5424, tint: -0.4 }, { temperature: 5400, tint: 0 }],
		[{ temperature: 1800, tint: -180 }, { temperature: 2000, tint: -150 }],
		[{ temperature: 61000, tint: 180 }, { temperature: 50000, tint: 150 }],
		[{ temperature: Number.NaN, tint: Number.POSITIVE_INFINITY }, { temperature: 5500, tint: 0 }],
	])('starts a RAW as shot at %o on the steps and within the ranges, as %o', (asShot, expected) => {
		const { temperature, tint } = neutral({ kind: 'raw', asShot }).values

		expect({ temperature, tint }).toEqual(expected)
	})

	it('reads every value of a tint-only edit back as it was written', () => {
		const edit = withValues({ ...neutral(RAW).values, tint: 12 })
		const written = PARAMS.filter((spec) => spec.id in edit.values).map((spec) => [spec, edit.values[spec.id]!.toFixed(spec.digits)] as const)

		const read = withValues(Object.fromEntries(written.map(([spec, text]) => [spec.id, clampValue(spec, Number(text))!])))

		expect(read.values).toEqual(edit.values)
		expect(read.values.temperature).toBe(5450)
		expect(equalSettings(read, edit, RAW)).toBe(true)
	})

	it('starts a RAW without as-shot values at daylight', () => {
		expect(neutral({ kind: 'raw' }).values).toMatchObject({ temperature: 5500, tint: 0 })
	})
})

describe('isNeutral', () => {
	it('counts missing settings as neutral', () => {
		expect(isNeutral(withValues({}), RAW)).toBe(true)
		expect(isNeutral(withValues({ contrast: 0 }), RENDERED)).toBe(true)
	})

	it('judges a value by the neutral value of the kind', () => {
		const sharpened = withValues({ sharpening: 40 })

		expect(isNeutral(sharpened, RAW)).toBe(true)
		expect(isNeutral(sharpened, RENDERED)).toBe(false)
	})

	it('ignores a parameter of the other kind', () => {
		expect(isNeutral(withValues({ noiseReduction: 30 }), RENDERED)).toBe(true)
	})

	it.each<[string, EditSettings]>([
		['a value', withValues({ contrast: 1 })],
		['black and white', { values: {}, grayscale: true, crop: null }],
		['a crop', { values: {}, grayscale: false, crop: CROP }],
	])('is false with %s', (_name, settings) => {
		expect(isNeutral(settings, RENDERED)).toBe(false)
	})
})

describe('equalSettings', () => {
	const edit: EditSettings = { values: { exposure: 0.65 }, grayscale: true, crop: CROP }

	it('holds for equal settings, a missing one counting as neutral', () => {
		expect(equalSettings(edit, { values: { exposure: 0.65, contrast: 0 }, grayscale: true, crop: { ...CROP } }, RENDERED)).toBe(true)
		expect(equalSettings(withValues({ sharpening: 40 }), withValues({}), RAW)).toBe(true)
		expect(equalSettings(withValues({ sharpening: 40 }), withValues({}), RENDERED)).toBe(false)
	})

	it.each<[string, EditSettings]>([
		['another value', { ...edit, values: { exposure: 0.7 } }],
		['a missing value', { ...edit, values: {} }],
		['colour', { ...edit, grayscale: false }],
		['no crop', { ...edit, crop: null }],
		['another cx', { ...edit, crop: { ...CROP, cx: 0 } }],
		['another cy', { ...edit, crop: { ...CROP, cy: 0 } }],
		['another width', { ...edit, crop: { ...CROP, w: 31 } }],
		['another height', { ...edit, crop: { ...CROP, h: 21 } }],
		['another angle', { ...edit, crop: { ...CROP, angle: 0 } }],
	])('fails for %s, in either order', (_name, other) => {
		expect(equalSettings(edit, other, RENDERED)).toBe(false)
		expect(equalSettings(other, edit, RENDERED)).toBe(false)
	})
})
