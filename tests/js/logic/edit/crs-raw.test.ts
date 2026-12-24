// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { readEdit, writeEdit } from '../../../../src/logic/edit/crs.ts'
import { neutral } from '../../../../src/logic/edit/schema.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 5437, tint: 7.4 } }
const SIZE = { width: 6000, height: 4000 }
const ABSOLUTE = ['crs:WhiteBalance', 'crs:Temperature', 'crs:Tint', 'honeycomb:AsShotTemperature', 'honeycomb:AsShotTint']
const INCREMENTS = ['crs:IncrementalTemperature', 'crs:IncrementalTint']

const read = (props: Record<string, string>, source = RAW) => readEdit(new Map(Object.entries(props)), SIZE, source)
const edit = (values: Record<string, number>): EditSettings => ({ values, grayscale: false, crop: null })
const write = (values: Record<string, number>, source = RAW) => writeEdit(edit(values), SIZE, source, new Set())
const pick = (map: ReadonlyMap<string, string | null>, names: readonly string[]) => names.map((name) => map.get(name))

describe('the white balance of a RAW picture', () => {
	// spec: EDIT-011.5 (serialisation)
	it('is written as five properties with the snapped as-shot note, and without increments', () => {
		const map = write({ temperature: 6500, tint: -12, incrementalTemperature: 20 })

		expect(pick(map, ABSOLUTE)).toEqual(['Custom', '6500', '-12', '5450', '+7'])
		expect(pick(map, INCREMENTS)).toEqual([null, null])
		expect(map.get('crs:HasSettings')).toBe('True')
	})

	// spec: EDIT-011.5 (serialisation)
	it.each([
		[{ temperature: 6500 }, ['Custom', '6500', '+7', '5450', '+7']],
		[{ tint: 0 }, ['Custom', '5450', '0', '5450', '+7']],
	])('is written whole when only one of the two moved: %o', (values, expected) => {
		expect(pick(write(values), ABSOLUTE)).toEqual(expected)
	})

	// spec: EDIT-011.5 (serialisation)
	it('writes nothing for As Shot', () => {
		const map = writeEdit(neutral(RAW), SIZE, RAW, new Set())

		expect(pick(map, [...ABSOLUTE, ...INCREMENTS])).toEqual(Array.from({ length: 7 }).fill(null))
	})

	it('leaves the note alone while the as-shot values are not known', () => {
		const map = write({ temperature: 6500 }, { kind: 'raw' })

		expect(pick(map, ['crs:WhiteBalance', 'crs:Temperature', 'crs:Tint'])).toEqual(['Custom', '6500', '0'])
		expect(map.has('honeycomb:AsShotTemperature')).toBe(false)
		expect(map.has('honeycomb:AsShotTint')).toBe(false)
	})

	it('survives a save of another setting when it equals the stand-in for unknown as-shot values', () => {
		const unknown: SourceFacts = { kind: 'raw' }
		const props = new Map([['crs:WhiteBalance', 'Custom'], ['crs:Temperature', '5500'], ['crs:Tint', '0'], ['honeycomb:AsShotTemperature', '5200'], ['honeycomb:AsShotTint', '+4'], ['crs:HasSettings', 'True']])
		const { settings } = readEdit(props, SIZE, unknown)
		const present = new Set(props.keys())

		const changed = writeEdit({ ...settings, values: { ...settings.values, exposure: 1 } }, SIZE, unknown, present)
		const untouched = writeEdit(settings, SIZE, unknown, present)

		expect(changed.get('crs:Exposure2012')).toBe('+1.00')
		expect(changed.get('crs:HasSettings')).toBe('True')
		for (const map of [changed, untouched]) {
			expect(ABSOLUTE.filter((name) => map.has(name))).toEqual([])
			expect(pick(map, INCREMENTS)).toEqual([null, null])
		}
		expect(untouched.has('crs:HasSettings')).toBe(false)
	})

	it('is not taken for a remaining setting where the sidecar has none', () => {
		expect(writeEdit(neutral({ kind: 'raw' }), SIZE, { kind: 'raw' }, new Set(['crs:HasSettings'])).get('crs:HasSettings')).toBeNull()
	})

	it('is as shot when the sidecar says so, whatever numbers stand beside it', () => {
		expect(read({ 'crs:WhiteBalance': 'As Shot', 'crs:Temperature': '6100', 'crs:Tint': '+20' })).toEqual({ settings: neutral(RAW), foreign: [], invalid: [] })
	})

	it.each(['Custom', 'Daylight', undefined])('takes the numbers beside %s', (name) => {
		const { settings, invalid } = read({ ...(name === undefined ? {} : { 'crs:WhiteBalance': name }), 'crs:Temperature': '6100', 'crs:Tint': '+20' })

		expect(settings.values).toMatchObject({ temperature: 6100, tint: 20 })
		expect(invalid).toEqual([])
	})

	it('names a white balance that has no numbers to apply', () => {
		const { settings, invalid } = read({ 'crs:WhiteBalance': 'Auto' })

		expect(settings).toEqual(neutral(RAW))
		expect(invalid).toEqual(['crs:WhiteBalance'])
	})

	// spec: EDIT-011.11
	it.each([['1000', '-200', 2000, -150], ['60000', '200', 50000, 150]])('clamps %s and %s', (temperature, tint, expectedTemperature, expectedTint) => {
		expect(read({ 'crs:Temperature': temperature, 'crs:Tint': tint }).settings.values).toMatchObject({ temperature: expectedTemperature, tint: expectedTint })
	})
})

describe('the other form of white balance', () => {
	// spec: EDIT-011.5 (serialisation)
	it('is not applied to a RAW picture and is removed', () => {
		const result = read({ 'crs:IncrementalTemperature': '+20', 'crs:IncrementalTint': '-5' })

		expect(result).toEqual({ settings: neutral(RAW), foreign: [], invalid: [] })
		expect(pick(write(result.settings.values), INCREMENTS)).toEqual([null, null])
	})

	// spec: EDIT-011.5 (serialisation)
	it('is not applied to a rendered picture, where it is another program\'s and stays', () => {
		const result = read({ 'crs:WhiteBalance': 'Custom', 'crs:Temperature': '6500', 'crs:Tint': '+9' }, RENDERED)
		const map = write({ incrementalTemperature: 20, incrementalTint: -5, temperature: 6500, tint: 9 }, RENDERED)

		expect(result).toEqual({ settings: neutral(RENDERED), foreign: ['crs:WhiteBalance', 'crs:Temperature', 'crs:Tint'], invalid: [] })
		expect(ABSOLUTE.filter((name) => map.has(name))).toEqual([])
		expect(pick(map, INCREMENTS)).toEqual(['+20', '-5'])
	})
})

describe('the profile', () => {
	// spec: EDIT-011.6 (serialisation)
	it.each([[0, null], [1, 'Neutral'], [2, 'Vivid']])('%d is written as %s and reads back', (profile, name) => {
		expect(write({ profile }).get('honeycomb:Profile')).toBe(name)
		expect(read(name === null ? {} : { 'honeycomb:Profile': name }).settings.values.profile).toBe(profile)
	})

	it('reads an unknown name as Standard and names the property', () => {
		const { settings, invalid } = read({ 'honeycomb:Profile': 'Velvia' })

		expect(settings.values.profile).toBe(0)
		expect(invalid).toEqual(['honeycomb:Profile'])
	})

	it('reads Standard by name without a complaint', () => {
		expect(read({ 'honeycomb:Profile': 'Standard' }).invalid).toEqual([])
	})

	it('is nothing for a rendered picture', () => {
		expect(write({ profile: 2 }, RENDERED).get('honeycomb:Profile')).toBeNull()
		expect(read({ 'honeycomb:Profile': 'Vivid' }, RENDERED)).toEqual({ settings: neutral(RENDERED), foreign: [], invalid: [] })
	})
})
