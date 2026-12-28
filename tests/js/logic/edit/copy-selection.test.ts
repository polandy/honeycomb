// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyGroup } from '../../../../src/logic/edit/copy-selection.ts'
import type { EditSettings, InputKind, SourceFacts } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { COPY_GROUPS, count, defaultSelection, groupState, preset, presetOf, toggle, toggleGroup } from '../../../../src/logic/edit/copy-selection.ts'
import { neutral, PARAMS } from '../../../../src/logic/edit/schema.ts'

const RENDERED: SourceFacts = { kind: 'rendered' }
const RAW: SourceFacts = { kind: 'raw', asShot: { temperature: 4850, tint: 7 } }
const set = (source: SourceFacts, values: Record<string, number>, extra: Partial<EditSettings> = {}): EditSettings => ({ ...neutral(source), values: { ...neutral(source).values, ...values }, ...extra })
function group(id: string, kind: InputKind = 'rendered'): CopyGroup {
	return COPY_GROUPS[kind].find((entry) => entry.id === id)!
}
function counts(selection: ReadonlySet<string>, kind: InputKind): string[] {
	return COPY_GROUPS[kind].map((entry) => {
		const { checked, total } = count(selection, entry)
		return `${entry.id} ${checked}/${total}`
	})
}

describe('COPY_GROUPS', () => {
	it.each<InputKind>(['rendered', 'raw'])('puts every parameter of a %s picture into exactly one setting', (kind) => {
		const registered = PARAMS.filter((spec) => spec.inputs?.includes(kind) ?? true).map((spec) => spec.id)
		const held = COPY_GROUPS[kind].flatMap((entry) => entry.settings).flatMap((setting) => setting.params)

		expect([...held].sort()).toEqual([...registered].sort())
	})

	it('names each setting once per kind', () => {
		for (const groups of Object.values(COPY_GROUPS)) {
			const ids = groups.flatMap((entry) => entry.settings).map((setting) => setting.id)
			expect(new Set(ids).size).toBe(ids.length)
		}
	})

	it('holds White balance as one setting of a RAW, in place of the increments', () => {
		expect(group('colour', 'raw').settings.map((setting) => setting.label)).toEqual(['White balance', 'Vibrance', 'Saturation', 'Black and white'])
		expect(group('colour').settings.map((setting) => setting.label)).toEqual(['Temp', 'Tint', 'Vibrance', 'Saturation', 'Black and white'])
	})
})

describe('defaultSelection', () => {
	it('leaves Crop and Geometry unchecked on a rendered picture', () => {
		expect(counts(defaultSelection(), 'rendered')).toEqual(['crop 0/2', 'light 6/6', 'colour 5/5', 'effects 4/4', 'detail 1/1', 'geometry 0/2'])
	})

	it('adds Profile and Noise reduction on a RAW picture', () => {
		expect(counts(defaultSelection(), 'raw')).toEqual(['crop 0/2', 'light 6/6', 'colour 4/4', 'effects 4/4', 'detail 2/2', 'geometry 0/2', 'profile 1/1'])
	})
})

describe('preset', () => {
	// spec: EDIT-006.4
	it.each([RENDERED, RAW])('checks every setting with All and none with None ($kind)', (source) => {
		const settings = neutral(source)
		const all = preset('all', settings, source)

		expect(COPY_GROUPS[source.kind].map((entry) => groupState(all, entry))).toEqual(COPY_GROUPS[source.kind].map(() => 'all'))
		expect(preset('none', settings, source).size).toBe(0)
	})

	// spec: EDIT-006.4
	it.each([RENDERED, RAW])('is None with Modified on an unedited photo ($kind)', (source) => {
		expect(preset('modified', neutral(source), source).size).toBe(0)
	})

	// spec: EDIT-006.4
	it('checks exactly the settings away from neutral with Modified', () => {
		const settings = set(RENDERED, { exposure: 1, incrementalTint: -3, vignetteFeather: 70 }, { grayscale: true, crop: { cx: 0, cy: 0, w: 10, h: 10, angle: 0 } })

		expect([...preset('modified', settings, RENDERED)].sort()).toEqual(['crop', 'exposure', 'grayscale', 'incrementalTint', 'vignette'])
	})

	it('checks Straighten with Modified on a turned crop', () => {
		const settings = set(RENDERED, {}, { crop: { cx: 0, cy: 0, w: 10, h: 10, angle: 2.5 } })

		expect([...preset('modified', settings, RENDERED)].sort()).toEqual(['crop', 'straighten'])
	})

	it('measures a RAW from its as-shot white balance and default sharpening', () => {
		const settings = set(RAW, { tint: 12 })

		expect([...preset('modified', settings, RAW)]).toEqual(['whiteBalance'])
		expect([...preset('modified', set(RAW, { sharpening: 0 }), RAW)]).toEqual(['sharpening'])
	})

	it('counts a missing value as neutral', () => {
		expect(preset('modified', { values: {}, grayscale: false, crop: null }, RAW).size).toBe(0)
	})
})

describe('presetOf', () => {
	const settings = set(RENDERED, { exposure: 1 })

	// spec: EDIT-006.4
	it.each(['all', 'modified', 'none'] as const)('names the preset %s', (name) => {
		expect(presetOf(preset(name, settings, RENDERED), settings, RENDERED)).toBe(name)
	})

	// spec: EDIT-006.4
	it('is null, shown as Custom, for a selection that matches no preset', () => {
		expect(presetOf(defaultSelection(), settings, RENDERED)).toBeNull()
		expect(presetOf(new Set(['contrast']), settings, RENDERED)).toBeNull()
	})

	it('ignores settings the picture does not have', () => {
		expect(presetOf(new Set(['profile', 'whiteBalance']), settings, RENDERED)).toBe('none')
	})

	it('is None before Modified on an unedited photo', () => {
		expect(presetOf(new Set(), neutral(RENDERED), RENDERED)).toBe('none')
	})
})

describe('groupState and toggling', () => {
	it('is some with one of six, then all, then none', () => {
		const light = group('light')
		const one = toggle(new Set<string>(), 'contrast')

		expect([groupState(one, light), count(one, light)]).toEqual(['some', { checked: 1, total: 6 }])
		const all = toggleGroup(one, light)
		expect(groupState(all, light)).toBe('all')
		expect(groupState(toggleGroup(all, light), light)).toBe('none')
	})

	it('toggles one setting without touching the given selection', () => {
		const selection = new Set(['contrast'])

		expect([...toggle(selection, 'contrast')]).toEqual([])
		expect([...toggle(selection, 'crop')].sort()).toEqual(['contrast', 'crop'])
		expect([...selection]).toEqual(['contrast'])
	})

	it('leaves other groups as they were', () => {
		const selection = toggleGroup(new Set(['crop', 'exposure']), group('light'))

		expect(selection.has('crop')).toBe(true)
		expect(toggleGroup(selection, group('light')).size).toBe(1)
	})
})
