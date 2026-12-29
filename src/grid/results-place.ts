// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { GridPlace } from './photo-grid-props.ts'

import { nextTick, watch } from 'vue'
import { AT_THE_CHANGE } from '../shared/after-render.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** The search whose results take the folder's place in the grid. */
interface PlacedSearch {
	readonly open: Readonly<Ref<boolean>>
	/** Whether a found folder shows in place of the results. */
	readonly away: Readonly<Ref<boolean>>
	readonly showing: Readonly<Ref<boolean>>
	/** Where the results were left; it outlives the grid screen. */
	readonly place: Ref<GridPlace>
}

/** The photo grid as far as its place goes. */
interface PlacedGrid {
	place: () => GridPlace
	restorePlace: (kept: GridPlace) => Promise<void>
}

/** Gives the folder its place back when the search closes (SEARCH-003.11) and the results theirs when they show again (SEARCH-003.9, BROWSE-006.6). */
export function useResultsPlace(search: PlacedSearch, grid: () => PlacedGrid | null): void {
	let placeBefore: GridPlace = null
	const restore = (kept: GridPlace) => fireAndLog(nextTick().then(() => grid()?.restorePlace(kept)), 'Could not give the grid its place back')

	watch(search.open, (open) => {
		if (open) {
			placeBefore = grid()?.place() ?? null
		}
	}, { flush: 'pre' })
	// At once, as the found folder's progress may take the screen's place in the same update; the folder opens at its own start.
	watch(search.away, (away) => {
		if (away) {
			search.place.value = grid()?.place() ?? null
			placeBefore = null
		}
	}, { flush: AT_THE_CHANGE })
	watch(search.showing, (showing) => {
		restore(showing ? search.place.value : placeBefore)
		if (!showing) {
			placeBefore = null
		}
	})
	if (search.showing.value) {
		restore(search.place.value)
	}
}
