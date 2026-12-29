// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HistoryApi } from '../shared/browser-location.ts'

/** The part of the page's history the search reads: which entry shows, and a step back. */
export type EntryApi = Pick<HistoryApi, 'entry' | 'back'>

/** Which history entries belong to the open search, so Back and Forward keep or close it (BROWSE-006.5, .6). */
export function useSearchEntries(location: EntryApi | undefined) {
	/** The first entry of the open search. */
	let first: number | null = null
	/** The entry that showed its results last. */
	let shown: number | null = null
	/** The entry a step back was asked from, until the results show. */
	let steppedFrom: number | null = null

	return {
		/** Notes whether the shown entry now holds the results' address or another one. */
		written(results: boolean) {
			if (location === undefined) {
				return
			}
			if (results) {
				shown = location.entry()
				steppedFrom = null
				first = Math.min(first ?? shown, shown)
			} else if (shown !== null && shown === location.entry()) {
				shown = null
			}
		},
		/** Forgets the entries of a search that closed. */
		forget() {
			first = null
			shown = null
			steppedFrom = null
		},
		/** Whether the shown entry was added after the search opened, as that of a folder opened from its results. */
		follows: () => location !== undefined && first !== null && location.entry() > first,
		/** Goes back to the results when they are the entry before; false when they are not. */
		stepBack(): boolean {
			if (location === undefined || shown === null || location.entry() !== shown + 1) {
				return false
			}
			// The browser takes the step later, so a second press must not add another.
			if (steppedFrom !== location.entry()) {
				steppedFrom = location.entry()
				location.back()
			}
			return true
		},
	}
}
