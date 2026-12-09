// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { ref, watch } from 'vue'
import { barVisibility, INITIAL_BAR } from '../logic/bar-visibility.ts'

/** What decides whether the bar may hide; `barHeight` is read at each scroll. */
export interface BarOnScrollSeams {
	readonly barHeight: () => number
	/** Whether the bar hides at all, for instance on a narrow window only. */
	readonly enabled: () => boolean
	/** Whether the user needs the bar now: an open selection or search field. */
	readonly pinned: () => boolean
}

/** Whether the bar is hidden, fed with the grid's scroll positions (APP-006). */
export function useBarOnScroll(seams: BarOnScrollSeams) {
	const hidden = ref(false)
	let state = INITIAL_BAR

	watch(() => !seams.enabled() || seams.pinned(), (held) => {
		if (held) {
			state = { ...INITIAL_BAR, lastY: state.lastY }
			hidden.value = false
		}
	}, { flush: 'sync' })

	return {
		hidden,
		/** Takes the scroll position and the largest one. */
		scrolled(top: number, max: number) {
			if (!seams.enabled() || seams.pinned()) {
				state = { ...INITIAL_BAR, lastY: top }
				return
			}
			state = barVisibility(state, { y: top, barHeight: seams.barHeight(), maxY: max })
			hidden.value = state.hidden
		},
	}
}
