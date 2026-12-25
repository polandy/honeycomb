// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'

import { computed } from 'vue'

/** The decided hint as the loupe's `data-series-hint` says it: it shows, or it does not. */
export const SERIES_HINT_OPEN = 'open'
export const SERIES_HINT_NONE = 'none'

/** The view state the first-series hint reads and writes. */
export interface SeriesHintState {
	/** Whether the view state is read; until then both flags read as seen. */
	viewStateRead: Readonly<Ref<boolean>>
	gestureGuideSeen: Readonly<Ref<boolean>>
	seriesHintSeen: Readonly<Ref<boolean>>
	dismissSeriesHint(): void
}

/** The first-series hint (LOUPE-001.26): it waits for the gesture guide and shows at a picture of a series until it is dismissed for good. */
export function useSeriesHint(state: SeriesHintState, inSeries: () => boolean, seriesSettled: () => boolean) {
	const shown = computed(() => state.gestureGuideSeen.value && !state.seriesHintSeen.value && inSeries())
	const decided = computed(() => state.viewStateRead.value && (state.seriesHintSeen.value || (state.gestureGuideSeen.value && seriesSettled())))
	return {
		shown,
		/** Whether the hint shows, once that will no longer change on its own; undefined before (LOUPE-001.46). */
		decision: computed(() => (decided.value ? (shown.value ? SERIES_HINT_OPEN : SERIES_HINT_NONE) : undefined)),
		/** Dismisses the hint for good while it shows; using what it tells counts too. */
		dismiss() {
			if (shown.value) {
				state.dismissSeriesHint()
			}
		},
	}
}
