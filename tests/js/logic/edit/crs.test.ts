// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop, EditSettings, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EDIT_PROPERTIES, PROCESS_VERSION, readEdit, TOOL_DEFAULTS, writeEdit } from '../../../../src/logic/edit/crs.ts'
import { fit, fullCrop, maxRect } from '../../../../src/logic/edit/geometry.ts'
import { neutral, neutralValue, paramsOf } from '../../../../src/logic/edit/schema.ts'
import { editProperties } from '../../../../src/logic/xmp/edit-props.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { fixtureBytes } from '../xmp/xmp-builders.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 5450, tint: 7 } }
const KINDS: readonly SourceFacts[] = [RENDERED, RAW]
const SIZE = { width: 6000, height: 4000 }
const NOTHING: ReadonlySet<string> = new Set()
const VIGNETTE = ['Amount', 'Midpoint', 'Feather', 'Style', 'Roundness', 'HighlightContrast'].map((name) => `crs:PostCropVignette${name}`)
const CROP_NAMES = ['crs:HasCrop', 'crs:CropLeft', 'crs:CropTop', 'crs:CropRight', 'crs:CropBottom', 'crs:CropAngle']

const edit = (values: Record<string, number>, rest: Partial<EditSettings> = {}): EditSettings => ({ values, grayscale: false, crop: null, ...rest })
const read = (props: Record<string, string>, source = RENDERED) => readEdit(new Map(Object.entries(props)), SIZE, source)

/** The properties a write sets, without the removals. */
function setBy(write: ReadonlyMap<string, string | null>): Record<string, string> {
	return Object.fromEntries([...write].filter((entry): entry is [string, string] => entry[1] !== null))
}

/** What a sidecar holds after an edit is written into an empty one. */
const written = (settings: EditSettings, source = RENDERED, size = SIZE) => setBy(writeEdit(settings, size, source, NOTHING))

/** The settings a write sets, without the bookkeeping beside them. */
function settingsBy(settings: EditSettings, source = RENDERED): Record<string, string> {
	const bookkeeping = ['crs:HasSettings', 'crs:ProcessVersion', 'crs:Version']
	return Object.fromEntries(Object.entries(written(settings, source)).filter(([name]) => !bookkeeping.includes(name)))
}

function expectCrop(actual: Crop | null, expected: Crop): void {
	expect(actual).not.toBeNull()
	for (const key of ['cx', 'cy', 'w', 'h'] as const) {
		// A corner is rounded to six decimals, 0.003 px of this photo.
		expect(Math.abs(actual![key] - expected[key]), key).toBeLessThan(0.05)
	}
	expect(actual!.angle).toBe(expected.angle)
}

describe('the round trip', () => {
	const cases = KINDS.flatMap((source) => paramsOf(source.kind).flatMap((spec) => [spec.min, neutralValue(spec, source), spec.max]
		.map((value) => ({ source, kind: source.kind, spec, id: spec.id, value }))))

	// spec: EDIT-001.1
	it.each(cases)('$kind: $id at $value reads back as written', ({ source, spec, id, value }) => {
		const vignette = spec.parent === undefined ? {} : { [spec.parent]: -30 }
		const settings = edit({ ...neutral(source).values, ...vignette, [id]: value })

		const back = read(written(settings, source), source)

		expect(back).toEqual({ settings, foreign: [], invalid: [] })
	})

	it.each(KINDS)('reads an empty sidecar as the neutral edit of a $kind picture', (source) => {
		expect(read({}, source)).toEqual({ settings: neutral(source), foreign: [], invalid: [] })
	})

	it('keeps black and white', () => {
		const settings = edit(neutral(RENDERED).values, { grayscale: true })

		expect(settingsBy(settings)).toEqual({ 'crs:ConvertToGrayscale': 'True' })
		expect(read(written(settings)).settings).toEqual(settings)
	})
})

describe('the values written', () => {
	// spec: EDIT-001.3
	it('signs signed settings with ASCII characters and gives only Exposure decimals', () => {
		expect(settingsBy(edit({ exposure: 0.65, shadows: -12, sharpening: 40, contrast: 7 }))).toEqual({
			'crs:Exposure2012': '+0.65',
			'crs:Shadows2012': '-12',
			'crs:Sharpness': '40',
			'crs:Contrast2012': '+7',
		})
		expect(settingsBy(edit({ exposure: -1.5 }))).toEqual({ 'crs:Exposure2012': '-1.50' })
	})

	it('writes a value off its step or range as it would be read', () => {
		expect(settingsBy(edit({ exposure: 0.1 + 0.2, contrast: 400, shadows: -0.2 }))).toEqual({ 'crs:Exposure2012': '+0.30', 'crs:Contrast2012': '+100' })
	})

	// spec: EDIT-001.2
	it.each([[RENDERED, '40', undefined], [RAW, undefined, '0']] as const)('judges Sharpening by the kind: %o', (source, at40, at0) => {
		expect(written(edit({ sharpening: 40 }), source)['crs:Sharpness']).toBe(at40)
		expect(written(edit({ sharpening: 0 }), source)['crs:Sharpness']).toBe(at0)
	})

	// spec: EDIT-001.2
	it.each(KINDS)('removes every property of a neutral $kind edit and sets none', (source) => {
		const write = writeEdit(neutral(source), SIZE, source, new Set(['crs:HasSettings', 'crs:Exposure2012']))

		expect(setBy(write)).toEqual({})
		expect(write.get('crs:Exposure2012')).toBeNull()
		expect(write.get('crs:HasSettings')).toBeNull()
	})

	// spec: EDIT-001.4
	it('removes a setting that is back at neutral and keeps the others', () => {
		const present = new Set(['crs:Contrast2012', 'crs:Shadows2012', 'crs:HasSettings', 'crs:ProcessVersion', 'crs:Version'])

		const write = writeEdit(edit({ contrast: 0, shadows: 5 }), SIZE, RENDERED, present)

		expect(write.get('crs:Contrast2012')).toBeNull()
		expect(setBy(write)).toEqual({ 'crs:Shadows2012': '+5', 'crs:HasSettings': 'True' })
	})

	// spec: EDIT-001.4
	it('leaves HasSettings alone while a foreign setting remains', () => {
		const write = writeEdit(neutral(RENDERED), SIZE, RENDERED, new Set(['crs:HasSettings', 'crs:ToneCurvePV2012']))

		expect(write.has('crs:HasSettings')).toBe(false)
		expect(write.has('crs:ToneCurvePV2012')).toBe(false)
	})

	it.each(['crs:Version', 'crs:ProcessVersion', 'crs:HasCrop', 'crs:AlreadyApplied', 'crs:RawFileName', 'xmp:Rating'])('does not take %s for a foreign setting', (name) => {
		expect(writeEdit(neutral(RENDERED), SIZE, RENDERED, new Set([name])).get('crs:HasSettings')).toBeNull()
	})

	// spec: EDIT-001.2
	it('writes the versions only where the sidecar has none', () => {
		expect(PROCESS_VERSION).toBe('15.4')
		expect(written(edit({ contrast: 1 }))).toEqual({ 'crs:Contrast2012': '+1', 'crs:HasSettings': 'True', 'crs:ProcessVersion': '15.4', 'crs:Version': '17.0' })

		const besideOne = writeEdit(edit({ contrast: 1 }), SIZE, RENDERED, new Set(['crs:ProcessVersion']))
		expect(besideOne.has('crs:ProcessVersion')).toBe(false)
		expect(besideOne.get('crs:Version')).toBe('17.0')
	})
})

describe('the vignette', () => {
	// spec: EDIT-001.5
	it('is written with all its companions', () => {
		expect(settingsBy(edit({ vignette: -30, vignetteMidpoint: 40, vignetteFeather: 60 }))).toEqual({
			'crs:PostCropVignetteAmount': '-30',
			'crs:PostCropVignetteMidpoint': '40',
			'crs:PostCropVignetteFeather': '60',
			'crs:PostCropVignetteStyle': '1',
			'crs:PostCropVignetteRoundness': '0',
			'crs:PostCropVignetteHighlightContrast': '0',
		})
	})

	// spec: EDIT-001.5
	it('writes Midpoint and Feather at their neutral value too', () => {
		expect(settingsBy(edit({ vignette: 10 }))).toMatchObject({ 'crs:PostCropVignetteMidpoint': '50', 'crs:PostCropVignetteFeather': '50' })
	})

	// spec: EDIT-001.5
	it('is removed whole at amount 0', () => {
		const write = writeEdit(edit({ vignette: 0, vignetteMidpoint: 40, vignetteFeather: 60 }), SIZE, RENDERED, NOTHING)

		expect(VIGNETTE.map((name) => write.get(name))).toEqual([null, null, null, null, null, null])
		expect(write.get('crs:HasSettings')).toBeNull()
	})

	it('reads companions without an amount as no edit', () => {
		expect(read({ 'crs:PostCropVignetteAmount': '0', 'crs:PostCropVignetteMidpoint': '40' }).settings).toEqual(neutral(RENDERED))
	})
})

describe('the values read', () => {
	// spec: EDIT-001.1
	it.each([
		['crs:Exposure2012', '+9.00', 'exposure', 5],
		['crs:Contrast2012', '-250', 'contrast', -100],
		['crs:Exposure2012', '+0.33', 'exposure', 0.35],
		['crs:Contrast2012', ' 12.4 ', 'contrast', 12],
	])('%s %j is %s %d', (name, text, id, value) => {
		const { settings, invalid } = read({ [name]: text })

		expect(settings.values[id]).toBe(value)
		expect(invalid).toEqual([])
	})

	// spec: EDIT-001.1
	it.each(['', 'warm', 'NaN', '12px', '\u221212', '1e3', '9'.repeat(400)])('takes %j for absent and names the property', (text) => {
		const { settings, invalid } = read({ 'crs:Contrast2012': text, 'crs:Shadows2012': '+5' })

		expect(settings.values).toEqual({ ...neutral(RENDERED).values, shadows: 5 })
		expect(invalid).toEqual(['crs:Contrast2012'])
	})

	it.each([['True', true, []], ['true', true, []], ['False', false, []], ['yes', false, ['crs:ConvertToGrayscale']]])('reads ConvertToGrayscale %s', (text, grayscale, invalid) => {
		const result = read({ 'crs:ConvertToGrayscale': text })

		expect(result.settings.grayscale).toBe(grayscale)
		expect(result.invalid).toEqual(invalid)
	})
})

describe('foreign settings', () => {
	// spec: EDIT-001.10
	it('names what honeycomb does not render, and not what is its own, a tool default or bookkeeping', () => {
		const { foreign } = read({
			'crs:Exposure2012': '+0.65',
			'crs:ToneCurvePV2012': '',
			'crs:CameraProfile': 'Camera Standard',
			'crs:Look': '',
			'crs:ColorNoiseReduction': '25',
			'crs:LuminanceSmoothing': '0',
			'crs:Sharpness': '40',
			'crs:Version': '17.0',
			'crs:ProcessVersion': '15.4',
			'crs:HasSettings': 'True',
			'crs:HasCrop': 'False',
			'crs:AlreadyApplied': 'False',
			'crs:RawFileName': 'IMG_1.NEF',
			'darktable:history': '',
			'honeycomb:KeepRaw': 'True',
		})

		expect(foreign).toEqual(['crs:ToneCurvePV2012', 'crs:CameraProfile', 'crs:Look'])
	})

	// spec: EDIT-001.10
	it('names a setting away from the tool default', () => {
		expect(read({ 'crs:ColorNoiseReduction': '30' }).foreign).toEqual(['crs:ColorNoiseReduction'])
		expect([...TOOL_DEFAULTS]).toEqual([['crs:Sharpness', 40], ['crs:LuminanceSmoothing', 0], ['crs:ColorNoiseReduction', 25]])
	})

	it('keeps noise reduction on a rendered picture, where honeycomb does not render it', () => {
		const present = new Set(['crs:LuminanceSmoothing', 'crs:HasSettings'])
		const write = writeEdit(neutral(RENDERED), SIZE, RENDERED, present)

		expect(read({ 'crs:LuminanceSmoothing': '30' }).foreign).toEqual(['crs:LuminanceSmoothing'])
		expect(read({ 'crs:LuminanceSmoothing': '30' }, RAW).foreign).toEqual([])
		expect(write.has('crs:LuminanceSmoothing')).toBe(false)
		expect(write.has('crs:HasSettings')).toBe(false)
	})

	it('writes no name outside its own properties and the versions', () => {
		const settings = edit({ vignette: 5, temperature: 6000 }, { grayscale: true, crop: maxRect(1, 2, SIZE) })
		for (const source of KINDS) {
			const names = [...writeEdit(settings, SIZE, source, NOTHING).keys()].filter((name) => !EDIT_PROPERTIES.has(name))
			expect(names.sort()).toEqual(['crs:ProcessVersion', 'crs:Version'])
		}
	})
})

describe('settings of another program that honeycomb renders', () => {
	// spec: EDIT-001.9
	it('are the edit itself, and nothing is foreign', () => {
		const { settings, foreign } = read({ 'crs:Exposure2012': '+1.20', 'crs:Contrast2012': '-15' })

		expect(settings.values).toMatchObject({ exposure: 1.2, contrast: -15 })
		expect(foreign).toEqual([])
	})
})

describe('the white balance of another program', () => {
	const CUSTOM = { 'crs:WhiteBalance': 'Custom', 'crs:Temperature': '6100', 'crs:Tint': '+4' }

	// spec: EDIT-001.10
	it('is foreign on a rendered picture, and honeycomb\'s own on a RAW', () => {
		expect(read(CUSTOM).foreign).toEqual(['crs:WhiteBalance', 'crs:Temperature', 'crs:Tint'])
		expect(read(CUSTOM, RAW).foreign).toEqual([])
	})

	// spec: EDIT-001.10
	it('is not named on a rendered picture while it says As Shot', () => {
		expect(read({ 'crs:WhiteBalance': 'As Shot', 'crs:Temperature': '5200', 'crs:Tint': '+3' }).foreign).toEqual([])
	})

	// spec: EDIT-001.10
	it('is not named on a rendered picture where Custom stands alone beside the increments, and stays', () => {
		const props = { 'crs:WhiteBalance': 'Custom', 'crs:IncrementalTemperature': '+10' }
		const present = new Set(Object.keys(props))

		expect(read(props).foreign).toEqual([])
		expect(read(props).settings.values.incrementalTemperature).toBe(10)
		for (const settings of [edit({ incrementalTemperature: 20 }), neutral(RENDERED)]) {
			expect(writeEdit(settings, SIZE, RENDERED, present).has('crs:WhiteBalance')).toBe(false)
		}
	})

	// spec: EDIT-001.10
	it('names another mode that stands alone on a rendered picture', () => {
		expect(read({ 'crs:WhiteBalance': 'Daylight' }).foreign).toEqual(['crs:WhiteBalance'])
	})

	// spec: EDIT-001.8
	it('stays on a rendered picture through a save and a reset', () => {
		const present = new Set(Object.keys(CUSTOM))
		for (const settings of [edit({ exposure: 1 }), neutral(RENDERED)]) {
			const write = writeEdit(settings, SIZE, RENDERED, present)
			expect(Object.keys(CUSTOM).filter((name) => write.has(name))).toEqual([])
		}
	})
})

describe('the vignette companions of another program', () => {
	const OTHER = { 'crs:PostCropVignetteAmount': '-20', 'crs:PostCropVignetteStyle': '2', 'crs:PostCropVignetteRoundness': '-15', 'crs:PostCropVignetteHighlightContrast': '30' }
	const COMPANIONS = ['crs:PostCropVignetteStyle', 'crs:PostCropVignetteRoundness', 'crs:PostCropVignetteHighlightContrast']

	// spec: EDIT-001.10
	it('are foreign away from what honeycomb writes, and not at it', () => {
		expect(read(OTHER).foreign).toEqual(COMPANIONS)
		expect(read({ 'crs:PostCropVignetteStyle': '1', 'crs:PostCropVignetteRoundness': '0', 'crs:PostCropVignetteHighlightContrast': '+0' }).foreign).toEqual([])
	})

	// spec: EDIT-001.8
	it('are neither overwritten by a save nor removed by a reset', () => {
		const present = new Set([...Object.keys(OTHER), 'crs:HasSettings'])
		const { foreign } = read(OTHER)
		const saved = writeEdit(edit({ vignette: -30 }), SIZE, RENDERED, present, foreign)
		const reset = writeEdit(neutral(RENDERED), SIZE, RENDERED, present, foreign)

		expect(COMPANIONS.filter((name) => saved.has(name) || reset.has(name))).toEqual([])
		expect(saved.get('crs:PostCropVignetteAmount')).toBe('-30')
		expect(reset.get('crs:PostCropVignetteAmount')).toBeNull()
		expect(reset.has('crs:HasSettings')).toBe(false)
	})
})

describe('the crop', () => {
	const CROP: Crop = { cx: 120, cy: -80, w: 4500, h: 3000, angle: 3.5 }

	it('is two corners as fractions with at most six decimals, and an angle', () => {
		expect(settingsBy(edit({}, { crop: CROP }))).toEqual({
			'crs:HasCrop': 'True',
			'crs:CropLeft': '0.160962',
			'crs:CropTop': '0.07136',
			'crs:CropRight': '0.879038',
			'crs:CropBottom': '0.88864',
			'crs:CropAngle': '3.5',
		})
	})

	it('reads back', () => {
		expectCrop(read(written(edit({}, { crop: CROP }))).settings.crop, CROP)
	})

	// The numbers of a sidecar a Camera Raw based tool wrote for a 6016 x 4016 photo with the aspect locked.
	it('reads the frame a crs-aware tool drew, in its aspect and up to the edge', () => {
		const size = { width: 6016, height: 4016 }
		const props = { 'crs:HasCrop': 'True', 'crs:CropLeft': '0.011291', 'crs:CropTop': '0.040734', 'crs:CropRight': '0.988709', 'crs:CropBottom': '0.959266', 'crs:CropAngle': '-1.6' }

		const crop = readEdit(new Map(Object.entries({ ...props, 'crs:CropAngle': '-1.6237' })), size, RENDERED).settings.crop!

		expect(crop.w / crop.h).toBeCloseTo(6016 / 4016, 4)
		expect(crop.angle).toBe(-1.6)
		expect(readEdit(new Map(Object.entries(props)), size, RENDERED).settings.crop!.w).toBeGreaterThan(5700)
	})

	it('comes out byte-stable at the edge of the photo, at every angle', () => {
		for (let step = -450; step <= 450; step += 7) {
			for (const aspect of [0.2, 1, 1.5, 6]) {
				const first = written(edit({}, { crop: maxRect(aspect, step / 10, SIZE) }))
				const second = written(read(first).settings)
				expect(second, `${aspect} at ${step / 10}`).toEqual(first)
			}
		}
	})

	it('is none for the whole photo', () => {
		expect(written(edit({}, { crop: fullCrop(SIZE) }))).toEqual({})
		expect(read({ 'crs:HasCrop': 'True', 'crs:CropLeft': '0', 'crs:CropTop': '0', 'crs:CropRight': '1', 'crs:CropBottom': '1', 'crs:CropAngle': '0' })).toEqual({ settings: neutral(RENDERED), foreign: [], invalid: [] })
		expect(CROP_NAMES.map((name) => writeEdit(neutral(RENDERED), SIZE, RENDERED, NOTHING).get(name))).toEqual([null, null, null, null, null, null])
	})

	it.each([{}, { 'crs:HasCrop': 'False' }])('is none without HasCrop: %o', (flag) => {
		const result = read({ ...flag, 'crs:CropLeft': '0.2', 'crs:CropRight': '0.8' })

		expect(result.settings.crop).toBeNull()
		expect(result.invalid).toEqual([])
	})

	// spec: EDIT-001.1
	it('takes an unreadable side for the photo\'s edge and names it', () => {
		const result = read({ 'crs:HasCrop': 'True', 'crs:CropLeft': 'left', 'crs:CropRight': '0.5' })

		expectCrop(result.settings.crop, { cx: -1500, cy: 0, w: 3000, h: 4000, angle: 0 })
		expect(result.invalid).toEqual(['crs:CropLeft'])
	})

	// spec: EDIT-001.1
	it('clamps the sides to the photo and the angle to 45 degrees', () => {
		expectCrop(read({ 'crs:HasCrop': 'True', 'crs:CropLeft': '-0.5', 'crs:CropRight': '0.5', 'crs:CropBottom': '7' }).settings.crop, { cx: -1500, cy: 0, w: 3000, h: 4000, angle: 0 })
		expect(read({ 'crs:HasCrop': 'True', 'crs:CropLeft': '0.45', 'crs:CropTop': '0.4', 'crs:CropRight': '0.47', 'crs:CropBottom': '0.6', 'crs:CropAngle': '80' }).settings.crop!.angle).toBe(45)
	})

	it('shrinks a turned frame that leaves the photo', () => {
		const crop = read({ 'crs:HasCrop': 'True', 'crs:CropAngle': '10' }).settings.crop!

		expect(crop.angle).toBe(10)
		expectCrop(fit(crop, SIZE), crop)
		expect(crop.w).toBeLessThan(SIZE.width)
	})

	// spec: EDIT-001.1
	it('takes corners in the wrong order for no crop and names the property', () => {
		const result = read({ 'crs:HasCrop': 'True', 'crs:CropLeft': '0.8', 'crs:CropRight': '0.2' })

		expect(result.settings.crop).toBeNull()
		expect(result.invalid).toEqual(['crs:HasCrop'])
	})

	it('snaps the angle it writes', () => {
		expect(written(edit({}, { crop: { ...CROP, angle: 3.46 } }))).toEqual(written(edit({}, { crop: CROP })))
	})

	it('writes no empty frame', () => {
		expect(written(edit({}, { crop: { ...CROP, w: 0 } }))).toEqual({})
	})
})

describe('the fixtures', () => {
	// Written by ExifTool, so it proves no criterion yet: EDIT-001.13 asks for a crs-aware tool's file.
	const props = editProperties(readXmp(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../../../fixtures/edit/crs/known-edit.xmp')))))

	it('reads the known edit', () => {
		const { settings, foreign, invalid } = readEdit(props, SIZE, RENDERED)

		expect(settings.values).toEqual({ ...neutral(RENDERED).values, exposure: 0.65, shadows: -12, sharpening: 40, vignette: -30, vignetteMidpoint: 40, vignetteFeather: 60 })
		expect(settings.grayscale).toBe(false)
		expectCrop(settings.crop, { cx: 120, cy: -80, w: 4500, h: 3000, angle: 3.5 })
		expect(foreign).toEqual([])
		expect(invalid).toEqual([])
	})

	it('writes the known edit back byte for byte', () => {
		const own = Object.fromEntries([...props].filter(([name]) => EDIT_PROPERTIES.has(name)))
		const versions = { 'crs:ProcessVersion': props.get('crs:ProcessVersion'), 'crs:Version': props.get('crs:Version') }
		const { settings } = readEdit(props, SIZE, RENDERED)

		expect(setBy(writeEdit(settings, SIZE, RENDERED, new Set(props.keys())))).toEqual(own)
		expect(written(settings)).toEqual({ ...own, ...versions })
	})

	// spec: EDIT-001.10
	it('finds the curve, the look and the lens profile of another program', () => {
		const corpus = editProperties(readXmp(fixtureBytes('corpus/lightroom-classic.xmp')))
		const { settings, foreign, invalid } = readEdit(corpus, SIZE, RENDERED)

		expect(settings.values).toMatchObject({ exposure: 0.35, contrast: 12, highlights: -48, shadows: 31, texture: 8, clarity: 5 })
		expect(settings.crop?.angle).toBe(-1.2)
		expect([...foreign].sort()).toEqual(['crs:LensProfileEnable', 'crs:Look', 'crs:ToneCurvePV2012'])
		expect(invalid).toEqual([])
		expect(writeEdit(neutral(RENDERED), SIZE, RENDERED, new Set(corpus.keys())).has('crs:HasSettings')).toBe(false)
	})
})
