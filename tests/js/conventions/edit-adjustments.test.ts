// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { registry } from '../../../src/logic/edit/registry.ts'

const TESTS = new URL('../logic/edit/', import.meta.url)

/** The test file an adjustment needs: its id in kebab case. */
const testFile = (id: string) => `${id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.test.ts`

/** The adjustments without a test file of their name. */
function untested(ids: readonly string[], files: readonly string[]): string[] {
	return ids.filter((id) => !files.includes(testFile(id)))
}

describe('the registered adjustments', () => {
	it('names the one without a test file', () => {
		expect(untested(['toneRegions', 'exposure', 'sharpen'], ['tone-regions.test.ts', 'exposure.test.ts'])).toEqual(['sharpen'])
	})

	it('each have a test file of their name in tests/js/logic/edit', () => {
		const ids = registry.ordered().map((adjustment) => adjustment.id)

		expect(ids).toContain('exposure')
		expect(untested(ids, readdirSync(TESTS))).toEqual([])
	})
})
