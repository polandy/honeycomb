// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** What a scroll step knows about the list and its header. */
export interface HeaderScrollStep {
	hidden: boolean
	/** The scroll position before this step, and after it. */
	previousTop: number
	top: number
	scrollHeight: number
	clientHeight: number
	headerHeight: number
}

/** Whether the header is hidden after a scroll step: out on a scroll down, back on any scroll up, never in a list too short to scroll past it (FOLDERS-009.31). */
export function headerHiddenAfter(step: HeaderScrollStep): boolean {
	const room = step.scrollHeight - step.clientHeight
	if (room <= step.headerHeight || step.top <= 0 || step.top < step.previousTop) {
		return false
	}
	if (step.top > step.previousTop && step.top > step.headerHeight) {
		return true
	}
	return step.hidden
}
