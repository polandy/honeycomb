// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, EditSettings, ParamSpec, SourceFacts } from '../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { GROUPS, isAsShot, isChanged, rowsOf } from '../../../src/edit/edit-rows.ts'
import { paramLabel, valueText, valueWidth } from '../../../src/edit/edit-text.ts'
import { adjustments } from '../../../src/logic/edit/adjustments/index.ts'
import { createRegistry, registry } from '../../../src/logic/edit/registry.ts'
import { neutral, PARAMS } from '../../../src/logic/edit/schema.ts'

const JPEG: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 5200, tint: 8 } }

/** The parameter of an id. */
function param(id: string): ParamSpec {
	return PARAMS.find((spec) => spec.id === id)!
}

/** A stage that changes nothing, with these parameters. */
function stage(id: string, extra: Partial<Adjustment>): Adjustment {
	return { id, group: 'light', domain: 'gamma', inputs: ['rendered', 'raw'], params: [], needs: [], glsl: 'return c;', reference: (rgb) => rgb, ...extra }
}

/** The shipped stages with those the RAW slices add. */
const rawRegistry = createRegistry([
	...adjustments,
	stage('rawColour', { group: 'colour', inputs: ['raw'], params: ['temperature', 'tint', 'profile'].map(param) }),
	stage('denoise', { group: 'detail', inputs: ['raw'], params: [param('noiseReduction')] }),
])

/** The edit of a source with these values. */
function edited(source: SourceFacts, values: Record<string, number>, grayscale = false): EditSettings {
	const start = neutral(source)
	return { ...start, values: { ...start.values, ...values }, grayscale }
}

/** The rows of every group, each as its parameter, its planned setting or its type. */
function names(settings: EditSettings, source: SourceFacts, from = registry) {
	return Object.fromEntries(GROUPS.map((group) => [group, rowsOf(group, settings, source, from).map((row) => 'spec' in row ? row.spec.id : 'id' in row ? `later:${row.id}` : row.type)]))
}

describe('rowsOf', () => {
	// spec: EDIT-004.4
	it('has one row per setting in the order of the table, then the planned ones', () => {
		expect(names(neutral(JPEG), JPEG)).toEqual({
			light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'later:toneCurve'],
			colour: ['incrementalTemperature', 'incrementalTint', 'vibrance', 'saturation', 'grayscaleSwitch', 'later:whiteBalancePicker', 'later:colourMix', 'later:colourGrading'],
			effects: ['texture', 'clarity', 'dehaze', 'vignette', 'later:grain'],
			detail: ['sharpening', 'later:noiseReduction'],
		})
	})

	// spec: EDIT-004.4
	it('shows Midpoint and Feather below Vignette only while it is not 0', () => {
		expect(names(edited(JPEG, { vignette: -30 }), JPEG).effects).toEqual(['texture', 'clarity', 'dehaze', 'vignette', 'vignetteMidpoint', 'vignetteFeather', 'later:grain'])
	})

	// spec: EDIT-004.4
	it('has the RAW rows for a RAW, without the planned row its registry fulfils', () => {
		const rows = names(neutral(RAW), RAW, rawRegistry)

		expect(rows.colour).toEqual(['whiteBalanceList', 'temperature', 'tint', 'profile', 'vibrance', 'saturation', 'grayscaleSwitch', 'later:whiteBalancePicker', 'later:colourMix', 'later:colourGrading'])
		expect(rows.detail).toEqual(['sharpening', 'noiseReduction'])
		expect(names(neutral(JPEG), JPEG, rawRegistry)).toEqual(names(neutral(JPEG), JPEG))
	})

	it('takes a new adjustment from the registry, after the settings of the table', () => {
		const halation: ParamSpec = { ...param('texture'), id: 'halation', crs: 'Halation', label: 'Halation' }
		const extended = createRegistry([stage('halation', { group: 'effects', params: [halation] }), ...adjustments])

		expect(names(neutral(JPEG), JPEG, extended).effects).toEqual(['texture', 'clarity', 'dehaze', 'vignette', 'halation', 'later:grain'])
		expect(paramLabel(halation)).toBe('Halation')
	})
})

describe('isChanged', () => {
	const changed = (settings: EditSettings, source = JPEG) => GROUPS.filter((group) => isChanged(group, settings, source, registry))

	// spec: EDIT-004.7
	it('names the groups with a setting away from the neutral value of the kind', () => {
		expect(changed(neutral(JPEG))).toEqual([])
		expect(changed(edited(JPEG, { blacks: 1, dehaze: -3 }))).toEqual(['light', 'effects'])
		expect(changed(edited(JPEG, {}, true))).toEqual(['colour'])
		expect(changed(edited(JPEG, { sharpening: 40 }))).toEqual(['detail'])
		expect(changed(edited(RAW, { sharpening: 40 }), RAW)).toEqual([])
		expect(changed({ values: {}, grayscale: false, crop: null })).toEqual([])
	})

	// spec: EDIT-004.7
	it('leaves out Midpoint and Feather while there is no vignette', () => {
		expect(changed(edited(JPEG, { vignetteMidpoint: 20 }))).toEqual([])
		expect(changed(edited(JPEG, { vignetteMidpoint: 20, vignette: 5 }))).toEqual(['effects'])
	})

	// spec: EDIT-004.7
	it('knows a crop', () => {
		const crop = { cx: 0, cy: 0, w: 10, h: 10, angle: 0 }

		expect(isChanged('crop', neutral(JPEG), JPEG, registry)).toBe(false)
		expect(isChanged('crop', { ...neutral(JPEG), crop }, JPEG, registry)).toBe(true)
	})
})

describe('isAsShot', () => {
	it('holds until Temp or Tint leaves the camera value', () => {
		expect(isAsShot(neutral(RAW), RAW, rawRegistry)).toBe(true)
		expect(isAsShot(edited(RAW, { tint: 9 }), RAW, rawRegistry)).toBe(false)
		expect(isAsShot(edited(RAW, { temperature: 5250 }), RAW, rawRegistry)).toBe(false)
	})
})

describe('valueText', () => {
	// spec: EDIT-004.5
	it.each([
		['exposure', 0.65, '+0.65'],
		['exposure', -1, '−1.00'],
		['exposure', 0, '0'],
		['contrast', -12, '−12'],
		['contrast', 100, '+100'],
		['sharpening', 40, '40'],
		['temperature', 5500, '5500 K'],
	])('shows %s %d as %s', (id, value, text) => {
		expect(valueText(param(id), value)).toBe(text)
	})

	it('reserves the longest text and a digit for a wide sign', () => {
		expect(['exposure', 'contrast', 'sharpening', 'temperature'].map((id) => valueWidth(param(id)))).toEqual([6, 5, 4, 8])
	})
})
