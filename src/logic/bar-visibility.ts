// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How far the user scrolls in one direction before the bar follows, in CSS pixels. */
export const BAR_TRAVEL_PX = 24

/** Whether the bar is hidden, the last scroll position, and the signed travel since the direction last changed. */
export interface BarState {
	readonly hidden: boolean
	readonly lastY: number
	readonly travel: number
}

/** A bar that is shown and has not seen a scroll yet. */
export const INITIAL_BAR: BarState = { hidden: false, lastY: 0, travel: 0 }

/** The scroll position, the bar's height and the largest scroll position, all in CSS pixels. */
export interface BarInput {
	readonly y: number
	readonly barHeight: number
	readonly maxY: number
}

/** The bar's next state for a scroll position: hides on travel down, shows on travel up, shows at the top and keeps its state at the bottom. */
export function barVisibility(state: BarState, { y, barHeight, maxY }: BarInput): BarState {
	if (y < barHeight || maxY <= 0) {
		return { hidden: false, lastY: y, travel: 0 }
	}
	if (y > maxY - barHeight) {
		return { ...state, lastY: y }
	}
	const step = y - state.lastY
	const travel = Math.sign(step) === Math.sign(state.travel) ? state.travel + step : step
	if (travel >= BAR_TRAVEL_PX) {
		return { hidden: true, lastY: y, travel: 0 }
	}
	if (travel <= -BAR_TRAVEL_PX) {
		return { hidden: false, lastY: y, travel: 0 }
	}
	return { hidden: state.hidden, lastY: y, travel }
}
