// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SOURCE = readFileSync(new URL('../../../src/components/DuplicateGroupRow.vue', import.meta.url), 'utf8')

/** The declaration block of the first rule whose selector list contains `selector`. */
function blockOf(selector: string): string {
	const match = SOURCE.match(new RegExp(`${selector.replace(/[[\]().]/g, '\\$&')}[^{]*\\{([^}]*)\\}`))
	return match?.[1] ?? ''
}

describe('the open overlay of a duplicate row', () => {
	// spec: DUPLICATES-005.9
	it('keeps a transparent background in every state the global button styles recolour', () => {
		for (const state of ['', ':hover', ':focus', ':focus-visible', ':active', "[aria-expanded='true']"]) {
			const block = blockOf(`.duplicate-row .duplicate-row__open${state}`)
			expect(block, state).toMatch(/background(-color)?:\s*transparent\s*!important/)
		}
	})
})
