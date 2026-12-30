// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INFO_SHEET_QUERY } from '../../../src/logic/panel-width.ts'

describe('the info sheet\'s breakpoint', () => {
	// spec: LOUPE-001.50
	it('is the one the loupe lays the sheet out by', () => {
		const css = readFileSync('src/components/photo-loupe.css', 'utf8')
		const block = css.split('\n@media ').find((each) => each.includes('.photo-loupe__panel.loupe-info'))

		expect(block?.split(' {')[0]).toBe(INFO_SHEET_QUERY)
	})
})
