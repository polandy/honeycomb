// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop, EditSettings, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { copyOf, paste } from '../../../../src/logic/edit/clipboard.ts'
import { defaultSelection, preset } from '../../../../src/logic/edit/copy-selection.ts'
import { isValid, turn } from '../../../../src/logic/edit/geometry.ts'
import { neutral } from '../../../../src/logic/edit/schema.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 4850, tint: 7 } }
const OTHER_RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 6200, tint: -4 } }
const LANDSCAPE = { width: 6000, height: 4000 }
const PORTRAIT = { width: 4000, height: 6000 }
const set = (source: SourceFacts, values: Record<string, number>, extra: Partial<EditSettings> = {}): EditSettings => ({ ...neutral(source), values: { ...neutral(source).values, ...values }, ...extra })
const cropped = (crop: Crop | null) => set(RENDERED, {}, { crop })
const only = (...ids: string[]) => new Set(ids)
const everything = (source: SourceFacts) => preset('all', neutral(source), source)

/** Copies the settings of one picture and pastes them on another. */
function carry(from: EditSettings, fromSource: SourceFacts, to: EditSettings, toSource: SourceFacts, selection = everything(fromSource)) {
	return paste(to, LANDSCAPE, copyOf(from, LANDSCAPE, selection, fromSource), toSource)
}

describe('paste', () => {
	// spec: EDIT-006.8
	it('changes only the checked settings', () => {
		const from = set(RENDERED, { exposure: 1, saturation: 20 }, { grayscale: true })
		const to = set(RENDERED, { contrast: 5, saturation: -10 })

		const { settings, stayed } = carry(from, RENDERED, to, RENDERED, only('exposure'))

		expect(settings).toEqual(set(RENDERED, { exposure: 1, contrast: 5, saturation: -10 }))
		expect(stayed).toEqual([])
	})

	// spec: EDIT-006.8
	it('overwrites with a checked neutral value', () => {
		const to = set(RENDERED, { exposure: 2 }, { grayscale: true })

		expect(carry(neutral(RENDERED), RENDERED, to, RENDERED, only('exposure', 'grayscale')).settings).toEqual(neutral(RENDERED))
	})

	// spec: EDIT-006.8
	it('changes nothing with an empty selection', () => {
		const to = set(RENDERED, { exposure: 2 }, { crop: { cx: 5000, cy: 0, w: 100, h: 100, angle: 0 } })

		const result = carry(set(RENDERED, { exposure: 1 }), RENDERED, to, RENDERED, only())

		expect(result).toEqual({ settings: to, stayed: [] })
	})

	// spec: EDIT-006.9
	it('carries Vignette with Midpoint and Feather', () => {
		const from = set(RENDERED, { vignette: -30, vignetteMidpoint: 20, vignetteFeather: 80 })

		expect(carry(from, RENDERED, neutral(RENDERED), RENDERED, only('vignette')).settings).toEqual(from)
	})

	it('carries Black and white', () => {
		const from = set(RENDERED, {}, { grayscale: true })

		expect(carry(from, RENDERED, neutral(RENDERED), RENDERED, only('grayscale')).settings.grayscale).toBe(true)
	})

	it('copies a value missing on the source as neutral', () => {
		const from = { values: {}, grayscale: false, crop: null }

		expect(carry(from, RENDERED, set(RENDERED, { exposure: 2 }), RENDERED).settings).toEqual(neutral(RENDERED))
	})
})

describe('paste of a crop', () => {
	const frame: Crop = { cx: 600, cy: -400, w: 3000, h: 2000, angle: 0 }

	// spec: EDIT-006.9
	it('travels as a share of the photo', () => {
		const clip = copyOf(cropped(frame), LANDSCAPE, only('crop'), RENDERED)

		const { settings } = paste(neutral(RENDERED), { width: 3000, height: 2000 }, clip, RENDERED)

		expect(settings.crop).toEqual({ cx: 300, cy: -200, w: 1500, h: 1000, angle: 0 })
	})

	// spec: EDIT-006.9
	it.each([
		['another shape', PORTRAIT],
		['a square', { width: 1000, height: 1000 }],
		['the turned photo', { width: LANDSCAPE.height, height: LANDSCAPE.width }],
	])('is valid on a target of %s', (_name, size) => {
		const tilted: Crop = { cx: 1500, cy: 900, w: 2500, h: 1800, angle: 8 }
		const clip = copyOf(cropped(tilted), LANDSCAPE, only('crop', 'straighten'), RENDERED)

		const { crop } = paste(cropped(turn(tilted, 'right')), size, clip, RENDERED).settings

		expect(crop?.angle).toBe(8)
		expect(isValid(crop!, size)).toBe(true)
		expect(crop!.w).toBeGreaterThan(0)
	})

	it('keeps the angle of the target when only the frame is checked', () => {
		const to = cropped({ cx: 0, cy: 0, w: 1000, h: 1000, angle: 5 })

		const { crop } = carry(cropped(frame), RENDERED, to, RENDERED, only('crop')).settings

		expect(crop?.angle).toBe(5)
		expect(isValid(crop!, LANDSCAPE)).toBe(true)
	})

	it('keeps the frame of the target when only Straighten is checked', () => {
		const to = cropped(frame)
		const from = cropped({ ...frame, w: 100, angle: 3 })

		const { crop } = carry(from, RENDERED, to, RENDERED, only('straighten')).settings

		expect(crop).toMatchObject({ angle: 3, w: 3000, h: 2000 })
	})

	it('straightens an uncropped target and shrinks it onto the photo', () => {
		const from = cropped({ ...frame, angle: 3 })

		const { crop } = carry(from, RENDERED, neutral(RENDERED), RENDERED, only('straighten')).settings

		expect(crop?.angle).toBe(3)
		expect(crop!.w).toBeLessThan(LANDSCAPE.width)
		expect(isValid(crop!, LANDSCAPE)).toBe(true)
	})

	it('removes the crop when an uncropped photo is pasted', () => {
		const to = cropped({ ...frame, angle: 3 })

		expect(carry(neutral(RENDERED), RENDERED, to, RENDERED, only('crop', 'straighten')).settings.crop).toBeNull()
	})

	it('leaves a crop alone when neither Crop setting is checked', () => {
		const to = cropped({ cx: 5000, cy: 0, w: 100, h: 100, angle: 0 })

		expect(carry(cropped(frame), RENDERED, to, RENDERED, defaultSelection()).settings.crop).toEqual(to.crop)
	})
})

describe('paste between kinds', () => {
	const rawEdit = set(RAW, { exposure: 1, shadows: 45, temperature: 3200, tint: 20, profile: 2, noiseReduction: 30 })

	// spec: EDIT-012.3
	it('keeps the white balance, profile and noise reduction of a RAW off a rendered picture', () => {
		const to = set(RENDERED, { incrementalTemperature: 15, incrementalTint: -5 })

		const { settings, stayed } = carry(rawEdit, RAW, to, RENDERED)

		expect(settings).toEqual(set(RENDERED, { exposure: 1, shadows: 45, incrementalTemperature: 15, incrementalTint: -5 }))
		expect(stayed).toEqual(['whiteBalance', 'noiseReduction', 'profile'])
	})

	// spec: EDIT-012.3
	it('keeps the increments of a rendered picture off a RAW', () => {
		const from = set(RENDERED, { exposure: -1, incrementalTemperature: 30, incrementalTint: 10 })
		const to = set(RAW, { temperature: 3200, tint: 20, profile: 1 })

		const { settings, stayed } = carry(from, RENDERED, to, RAW)

		expect(settings).toEqual(set(RAW, { exposure: -1, temperature: 3200, tint: 20, profile: 1 }))
		expect(stayed).toEqual(['incrementalTemperature', 'incrementalTint'])
	})

	it('names nothing that was not checked', () => {
		expect(carry(rawEdit, RAW, neutral(RENDERED), RENDERED, only('exposure')).stayed).toEqual([])
	})

	// spec: EDIT-012.3
	it.each([
		['RAW onto rendered', RAW, RENDERED, 0],
		['rendered onto RAW', RENDERED, RAW, 40],
	])('arrives at the target\'s neutral from the source\'s neutral, %s', (_name, from, to, sharpening) => {
		const result = carry(neutral(from), from, set(to, { sharpening: 70 }), to)

		expect(result.settings.values.sharpening).toBe(sharpening)
	})

	// spec: EDIT-012.3
	it('carries a sharpening away from neutral as it is', () => {
		expect(carry(set(RAW, { sharpening: 0 }), RAW, set(RENDERED, { sharpening: 20 }), RENDERED).settings.values.sharpening).toBe(0)
		expect(carry(set(RENDERED, { sharpening: 25 }), RENDERED, neutral(RAW), RAW).settings.values.sharpening).toBe(25)
	})
})

describe('paste between two RAW pictures', () => {
	const balanceOf = ({ values }: EditSettings) => [values.temperature, values.tint]
	const to = set(OTHER_RAW, { temperature: 3000, tint: 30 })

	// spec: EDIT-012.4
	it('carries a custom white balance as the same temperature and tint', () => {
		const from = set(RAW, { temperature: 3200 })

		const { settings, stayed } = carry(from, RAW, to, OTHER_RAW)

		expect(balanceOf(settings)).toEqual([3200, 7])
		expect(stayed).toEqual([])
	})

	// spec: EDIT-012.4
	it('carries a custom tint with the temperature of the source', () => {
		expect(balanceOf(carry(set(RAW, { tint: 20 }), RAW, to, OTHER_RAW).settings)).toEqual([4850, 20])
	})

	// spec: EDIT-012.4
	it('carries As Shot as As Shot, so the target keeps its own value', () => {
		expect(balanceOf(carry(neutral(RAW), RAW, to, OTHER_RAW).settings)).toEqual([6200, -4])
	})
})
