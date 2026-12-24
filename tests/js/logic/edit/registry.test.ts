// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, ParamSpec } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { createRegistry, DuplicateRegistrationError, registry, SceneStageError } from '../../../../src/logic/edit/registry.ts'

function param(id: string, extra: Partial<ParamSpec> = {}): ParamSpec {
	return { id, crs: `Crs${id}`, label: id, min: 0, max: 1, step: 1, neutral: 0, digits: 0, signed: false, ...extra }
}

function adjustment(id: string, extra: Partial<Adjustment> = {}): Adjustment {
	return {
		id,
		group: 'light',
		domain: 'linear',
		inputs: ['rendered', 'raw'],
		params: [param(id)],
		needs: [],
		glsl: '',
		reference: (rgb) => rgb,
		...extra,
	}
}

const ids = (entries: readonly { readonly id: string }[]) => entries.map((entry) => entry.id)

describe('createRegistry', () => {
	it('is empty without adjustments', () => {
		const empty = createRegistry([])

		expect([empty.params(), empty.byGroup('light'), empty.ordered()]).toEqual([[], [], []])
	})

	it('keeps the registration order', () => {
		const adjustments = createRegistry([adjustment('c'), adjustment('a', { domain: 'gamma' }), adjustment('b')])

		expect(ids(adjustments.ordered())).toEqual(['c', 'a', 'b'])
		expect(ids(adjustments.params())).toEqual(['c', 'a', 'b'])
	})

	it('puts a scene stage before the profile curve', () => {
		const adjustments = createRegistry([adjustment('profile'), adjustment('exposure', { domain: 'scene', inputs: ['raw'] }), adjustment('sharpen', { domain: 'gamma' }), adjustment('tone', { domain: 'scene', inputs: ['raw'] })])

		expect(ids(adjustments.ordered())).toEqual(['exposure', 'tone', 'profile', 'sharpen'])
	})

	it('leaves stages and parameters of another kind out', () => {
		const adjustments = createRegistry([
			adjustment('noise', { inputs: ['raw'] }),
			adjustment('balance', { params: [param('shift', { inputs: ['rendered'] }), param('kelvin', { inputs: ['raw'] })] }),
		])

		expect(ids(adjustments.params('rendered'))).toEqual(['shift'])
		expect(ids(adjustments.params('raw'))).toEqual(['noise', 'kelvin'])
		expect(ids(adjustments.params())).toEqual(['noise', 'shift', 'kelvin'])
		expect(ids(adjustments.ordered('rendered'))).toEqual(['balance'])
		expect(ids(adjustments.byGroup('light', 'rendered'))).toEqual(['balance'])
	})

	it('lets adjustments of different kinds name one parameter and lists it once', () => {
		const exposure = param('exposure')
		const adjustments = createRegistry([
			adjustment('display', { inputs: ['rendered'], params: [exposure] }),
			adjustment('scene', { inputs: ['raw'], domain: 'scene', params: [exposure] }),
		])

		expect(ids(adjustments.params())).toEqual(['exposure'])
		expect(ids(adjustments.params('rendered'))).toEqual(['exposure'])
		expect(ids(adjustments.params('raw'))).toEqual(['exposure'])
	})

	it('rejects a parameter named by two adjustments that share one kind', () => {
		const exposure = param('exposure')

		expect(() => createRegistry([
			adjustment('both', { params: [exposure] }),
			adjustment('scene', { inputs: ['raw'], params: [exposure] }),
		])).toThrow(new DuplicateRegistrationError('parameter id', 'exposure'))
	})

	it.each([
		['parameter id', param('a', { crs: 'Other' }), 'a'],
		['crs name', param('b', { crs: 'Crsa' }), 'Crsa'],
	] as const)('rejects another entry with the same %s, even for another kind', (what, other, name) => {
		expect(() => createRegistry([
			adjustment('a', { inputs: ['rendered'] }),
			adjustment('b', { inputs: ['raw'], params: [other] }),
		])).toThrow(new DuplicateRegistrationError(what, name))
	})

	it('lists the stages of one group in pipeline order', () => {
		const adjustments = createRegistry([adjustment('vibrance', { group: 'colour' }), adjustment('contrast'), adjustment('exposure', { domain: 'scene', inputs: ['raw'] })])

		expect(ids(adjustments.byGroup('light'))).toEqual(['exposure', 'contrast'])
		expect(ids(adjustments.byGroup('colour'))).toEqual(['vibrance'])
		expect(adjustments.byGroup('detail')).toEqual([])
	})

	it.each([
		['adjustment id', [adjustment('a'), adjustment('a', { params: [] })], 'Two registrations of the adjustment id a.'],
		['parameter id', [adjustment('a'), adjustment('b', { params: [param('a', { crs: 'Other' })] })], 'Two registrations of the parameter id a.'],
		['crs name', [adjustment('a'), adjustment('b', { params: [param('b', { crs: 'Crsa' })] })], 'Two registrations of the crs name Crsa.'],
	])('rejects a second %s', (_name, adjustments, message) => {
		expect(() => createRegistry(adjustments)).toThrow(DuplicateRegistrationError)
		expect(() => createRegistry(adjustments)).toThrow(message)
	})

	it.each([
		['a rendered picture', ['rendered']],
		['both kinds', ['raw', 'rendered']],
	] as const)('refuses a scene stage for %s', (_name, inputs) => {
		const register = () => createRegistry([adjustment('light', { domain: 'scene', inputs })])

		expect(register).toThrow(SceneStageError)
		expect(register).toThrow('The scene stage light is registered for rendered pictures; only a RAW has a scene-referred head.')
	})
})

describe('registry', () => {
	it('holds the stages in pipeline order, Exposure for rendered pictures only', () => {
		expect(ids(registry.ordered('rendered'))).toEqual(['whiteBalance', 'dehaze', 'exposure', 'toneRegions', 'endPoints', 'contrast', 'localContrast', 'sharpen', 'vibrance', 'grayscale', 'vignette'])
		expect(ids(registry.ordered('raw'))).toEqual(['dehaze', 'toneRegions', 'endPoints', 'contrast', 'localContrast', 'sharpen', 'vibrance', 'grayscale', 'vignette'])
	})
})
