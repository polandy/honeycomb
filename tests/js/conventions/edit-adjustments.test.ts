// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Registry } from '../../../src/logic/edit/registry.ts'
import type { Adjustment } from '../../../src/logic/edit/schema.ts'

import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fixturesOf } from '../../../scripts/edit-fit/fixtures.ts'
import { adjustments } from '../../../src/logic/edit/adjustments/index.ts'
import { createRegistry, registry } from '../../../src/logic/edit/registry.ts'

const TESTS = new URL('../logic/edit/', import.meta.url)
const BLACK_AND_WHITE = 'grayscale'

/** The test file an adjustment needs: its id in kebab case. */
const testFile = (id: string) => `${id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.test.ts`

/** The adjustments without a test file of their name. */
function untested({ ordered }: Registry, files: readonly string[]): string[] {
	return ordered().map(({ id }) => id).filter((id) => !files.includes(testFile(id)))
}

/** The adjustments that no fixture of one of their input kinds moves. */
function withoutFixture(stages: Registry): string[] {
	return stages.ordered().filter(({ id, inputs, params }) => inputs.some((kind) => {
		const settings = fixturesOf(stages, kind).map((fixture) => fixture.settings)
		return id === BLACK_AND_WHITE
			? !settings.some(({ grayscale }) => grayscale)
			: !settings.some(({ values }) => params.some((spec) => spec.id in values))
	})).map(({ id }) => id)
}

/** A stage that no slider moves, so no fixture can be made for it. */
const oneTooMany: Adjustment = { id: 'filmCurve', group: 'light', domain: 'gamma', inputs: ['rendered'], params: [], needs: [], glsl: 'return c;', reference: (rgb) => rgb }

describe('the registered adjustments', () => {
	// spec: EDIT-002.9
	it('fail by name when one has no reference test or no fixture', () => {
		const stages = createRegistry([...adjustments, oneTooMany])

		expect(untested(stages, readdirSync(TESTS))).toEqual(['filmCurve'])
		expect(withoutFixture(stages)).toEqual(['filmCurve'])
	})

	// spec: EDIT-002.9
	it('each have a test file of their name in tests/js/logic/edit and a fixture', () => {
		expect(registry.ordered().map(({ id }) => id)).toContain('exposure')
		expect(untested(registry, readdirSync(TESTS))).toEqual([])
		expect(withoutFixture(registry)).toEqual([])
	})
})
