import type { BarState } from '../../../src/logic/bar-visibility.ts'

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { BAR_TRAVEL_PX, barVisibility, INITIAL_BAR } from '../../../src/logic/bar-visibility.ts'

const BAR = 80
const MAX = 2000
const at = (state: BarState, y: number) => barVisibility(state, { y, barHeight: BAR, maxY: MAX })

/** Feeds the positions one after the other and returns the last state. */
const scrollTo = (state: BarState, ...ys: number[]) => ys.reduce(at, state)
/** A shown bar with the user resting at 200 px. */
const RESTING: BarState = { hidden: false, lastY: 200, travel: 0 }

describe('barVisibility', () => {
	// spec: APP-006.1
	it('hides the bar once the user has scrolled down the travel in one direction', () => {
		expect(scrollTo(RESTING, 200 + BAR_TRAVEL_PX - 1).hidden).toBe(false)
		expect(scrollTo(RESTING, 200 + BAR_TRAVEL_PX).hidden).toBe(true)
	})

	// spec: APP-006.1
	it('adds up small steps in the same direction', () => {
		expect(scrollTo(RESTING, 210, 220, 230).hidden).toBe(true)
	})

	// spec: APP-006.2
	it('shows the bar again once the user has scrolled up the travel', () => {
		const hidden = scrollTo(RESTING, 300)

		expect(hidden.hidden).toBe(true)
		expect(at(hidden, 300 - BAR_TRAVEL_PX + 1).hidden).toBe(true)
		expect(at(hidden, 300 - BAR_TRAVEL_PX).hidden).toBe(false)
	})

	// spec: APP-006.3
	it('does not count a nudge: a reversal starts the travel over', () => {
		expect(scrollTo(RESTING, 215, 205, 220).hidden).toBe(false)
		expect(scrollTo(RESTING, 215, 205, 220).travel).toBe(15)
	})

	// spec: APP-006.4
	it('always shows the bar within its height of the top', () => {
		const hidden = scrollTo(RESTING, 300)

		expect(at(hidden, BAR - 1)).toEqual({ hidden: false, lastY: BAR - 1, travel: 0 })
		expect(at(INITIAL_BAR, 0).hidden).toBe(false)
	})

	// spec: APP-006.4
	it('counts overscroll above the top as the top', () => {
		const hidden = scrollTo(RESTING, 300)

		expect(at(hidden, -40).hidden).toBe(false)
	})

	// spec: APP-006.5
	it('keeps its state within the bar height of the bottom', () => {
		const hidden = scrollTo(RESTING, 300, MAX)
		const shown = scrollTo(RESTING, 210, MAX)

		expect(at(hidden, MAX - BAR + 1).hidden).toBe(true)
		expect(shown.hidden).toBe(false)
	})

	// spec: APP-006.5
	it('does not bounce back in when hiding shortens the scroll', () => {
		const hidden = scrollTo(INITIAL_BAR, 1700, 1740, 1990)
		// The bar's row returns to the grid, so the maximum shrinks and the position clamps up the page.
		const clamped = barVisibility(hidden, { y: 1920, barHeight: BAR, maxY: 1920 })

		expect(clamped.hidden).toBe(true)
	})

	// spec: APP-006.1
	it('shows the bar on a page that does not scroll', () => {
		expect(barVisibility({ hidden: true, lastY: 50, travel: 40 }, { y: 0, barHeight: BAR, maxY: 0 }).hidden).toBe(false)
	})
})
