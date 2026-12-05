// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { MIN_DECIDED_FOR_REVIEW } from '../../src/logic/year-review.ts'
import { logger } from '../../src/shared/logger.ts'
import { useYearReviewHint } from '../../src/statistics/year-review-hint.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { error: vi.fn() } }))

function hintOn(today: string, answer: () => Promise<unknown>, save: () => Promise<void> = async () => undefined, decided: (year: number) => Promise<number> = async () => MIN_DECIDED_FOR_REVIEW) {
	const saved: unknown[] = []
	const hint = useYearReviewHint({
		loadViewState: answer,
		saveViewState: async (patch) => {
			saved.push(patch)
			return save()
		},
	}, () => today, decided)
	return { hint, saved }
}

describe('useYearReviewHint', () => {
	// spec: STATS-001.26
	it('shows nothing until the view state is read, then the year not yet closed', async () => {
		const { hint } = hintOn('2026-12-01', async () => ({ year_review_hint_closed: 2025 }))
		expect(hint.year.value).toBeNull()

		await flushPromises()

		expect(hint.year.value).toBe(2026)
	})

	// spec: STATS-001.26
	it('stays away for a year already closed and outside December and January', async () => {
		const closed = hintOn('2026-12-01', async () => ({ year_review_hint_closed: 2026 }))
		const summer = hintOn('2026-07-01', async () => ({}))
		await flushPromises()

		expect(closed.hint.year.value).toBeNull()
		expect(summer.hint.year.value).toBeNull()
	})

	// spec: STATS-001.25
	it('stays away below the minimum of decided pictures, and asks only while a year is due', async () => {
		const asked: number[] = []
		const few = hintOn('2026-12-01', async () => ({}), undefined, async (year) => {
			asked.push(year)
			return MIN_DECIDED_FOR_REVIEW - 1
		})
		const summer = hintOn('2026-07-01', async () => ({}), undefined, async (year) => {
			asked.push(year)
			return 1000
		})
		await flushPromises()

		expect(few.hint.year.value).toBeNull()
		expect(summer.hint.year.value).toBeNull()
		expect(asked).toEqual([2026])
	})

	// spec: STATS-001.25
	it('logs a failed count and shows no hint', async () => {
		const { hint } = hintOn('2026-12-01', async () => ({}), undefined, () => Promise.reject(new Error('offline')))
		await flushPromises()

		expect(hint.year.value).toBeNull()
		expect(logger.error).toHaveBeenCalledWith('Could not count the decided pictures of the year.', { error: new Error('offline') })
	})

	// spec: STATS-001.48
	it('hides the hint at once on close and stores the year', async () => {
		const { hint, saved } = hintOn('2027-01-03', async () => ({}))
		await flushPromises()

		hint.close()

		expect(hint.year.value).toBeNull()
		expect(saved).toEqual([{ year_review_hint_closed: 2026 }])
	})

	// spec: STATS-001.48
	it('does nothing on close while no hint shows', async () => {
		const { hint, saved } = hintOn('2026-07-01', async () => ({}))
		await flushPromises()

		hint.close()

		expect(saved).toEqual([])
	})

	// spec: STATS-001.48
	it('logs a failed write and keeps the hint away for this visit', async () => {
		const error = new Error('offline')
		const { hint } = hintOn('2026-12-01', async () => ({}), async () => Promise.reject(error))
		await flushPromises()

		hint.close()
		await flushPromises()

		expect(hint.year.value).toBeNull()
		expect(logger.error).toHaveBeenCalledWith('Could not save the closed year-in-review hint.', { error })
	})

	// spec: STATS-001.48
	it('logs a failed read and shows no hint', async () => {
		const error = new Error('down')
		const { hint } = hintOn('2026-12-01', async () => Promise.reject(error))
		await flushPromises()

		expect(hint.year.value).toBeNull()
		expect(logger.error).toHaveBeenCalledWith('Could not read the closed year-in-review hint.', { error })
	})
})
