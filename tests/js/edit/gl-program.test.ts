// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Adjustment } from '../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { buildProgram } from '../../../src/edit/gl-program.ts'
import { adjustments } from '../../../src/logic/edit/adjustments/index.ts'
import { HeadNotAvailableError } from '../../../src/logic/edit/reference.ts'
import { registry } from '../../../src/logic/edit/registry.ts'
import { paramsOf } from '../../../src/logic/edit/schema.ts'

/** A stage that ships with no release. */
const grain: Adjustment = {
	id: 'grain',
	group: 'effects',
	domain: 'gamma',
	inputs: ['rendered'],
	params: [{ id: 'grainAmount', crs: 'GrainAmount', label: 'Grain', min: 0, max: 100, step: 1, neutral: 0, digits: 0, signed: false }],
	needs: [],
	glsl: 'return c + grainAmount;',
	reference: (rgb) => rgb,
}

describe('buildProgram', () => {
	// spec: EDIT-002.2
	it('holds every registered stage of a rendered picture once, in pipeline order', () => {
		const { stages } = buildProgram(adjustments, 'rendered')

		expect(stages).toEqual(registry.ordered('rendered').map(({ id }) => id))
		expect(stages).toEqual(['whiteBalance', 'dehaze', 'exposure', 'toneRegions', 'endPoints', 'contrast', 'localContrast', 'sharpen', 'vibrance', 'grayscale', 'vignette'])
	})

	// spec: EDIT-002.2
	it('has one uniform per parameter of a rendered picture and one for black and white', () => {
		const { uniforms } = buildProgram(adjustments, 'rendered')

		expect(uniforms.toSorted()).toEqual([...paramsOf('rendered').map(({ id }) => id), 'grayscale'].toSorted())
	})

	// spec: EDIT-002.2
	it('takes up a new stage and its parameter where it is registered', () => {
		const before = buildProgram(adjustments, 'rendered')
		const { stages, uniforms } = buildProgram([grain, ...adjustments], 'rendered')

		expect(stages).toEqual(['grain', ...before.stages])
		expect(uniforms).toEqual(['grainAmount', ...before.uniforms])
	})

	it('leaves out a stage of the other kind', () => {
		const { stages, uniforms } = buildProgram([{ ...grain, inputs: ['raw'] }, ...adjustments], 'rendered')

		expect(stages).toEqual(buildProgram(adjustments, 'rendered').stages)
		expect(uniforms).not.toContain('grainAmount')
	})

	it('has no stage and only the black and white uniform for an empty list', () => {
		expect(buildProgram([], 'rendered')).toMatchObject({ stages: [], uniforms: ['grayscale'] })
	})

	it('has no head for a RAW yet', () => {
		expect(() => buildProgram(adjustments, 'raw')).toThrow(HeadNotAvailableError)
	})
})
