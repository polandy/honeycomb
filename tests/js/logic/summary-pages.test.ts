// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { SUMMARY_PAGE, summaryPages } from '../../../src/logic/summary-pages.ts'

const rows = (count: number) => Array.from({ length: count }, (_, index) => index)

describe('summaryPages', () => {
	// spec: MOVE-005.10
	it('lists the first page of 200 and offers the next 200', () => {
		const { shown, more } = summaryPages(rows(450), 1)
		expect(SUMMARY_PAGE).toBe(200)
		expect(shown).toEqual(rows(200))
		expect(more).toBe(200)
	})

	// spec: MOVE-005.10
	it('offers only the fewer left on the last page, and nothing once all are shown', () => {
		expect(summaryPages(rows(450), 2).more).toBe(50)
		const all = summaryPages(rows(450), 3)
		expect(all.shown).toEqual(rows(450))
		expect(all.more).toBe(0)
	})

	it('lists exactly a page, fewer rows or none without offering more', () => {
		expect(summaryPages(rows(200), 1)).toEqual({ shown: rows(200), more: 0 })
		expect(summaryPages(rows(3), 1)).toEqual({ shown: rows(3), more: 0 })
		expect(summaryPages([], 1)).toEqual({ shown: [], more: 0 })
	})

	it('pages by the size given', () => {
		expect(summaryPages(rows(5), 2, 2)).toEqual({ shown: rows(4), more: 1 })
	})
})
