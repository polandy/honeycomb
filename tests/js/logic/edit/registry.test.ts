// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment, ParamSpec } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { createRegistry, DuplicateRegistrationError, registry } from '../../../../src/logic/edit/registry.ts'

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
		const adjustments = createRegistry([adjustment('profile'), adjustment('exposure', { domain: 'scene' }), adjustment('sharpen', { domain: 'gamma' }), adjustment('tone', { domain: 'scene' })])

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

	it('lists the stages of one group in pipeline order', () => {
		const adjustments = createRegistry([adjustment('vibrance', { group: 'colour' }), adjustment('contrast'), adjustment('exposure', { domain: 'scene' })])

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
})

describe('registry', () => {
	it('holds no stage yet', () => {
		expect(registry.ordered()).toEqual([])
	})
})
