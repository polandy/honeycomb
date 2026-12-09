// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { GridFocus } from '../grid/grid-hotkeys.ts'
import type { FocusMove } from '../logic/grid-layout.ts'
import type { HotkeyCommand } from '../logic/hotkeys.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'

/** What the keys over the search results act on. */
export interface SearchKeyTargets {
	/** Whether the results grid shows. */
	shown: () => boolean
	/** Whether the loupe shows the results. */
	overResults: () => boolean
	loupe: () => HotkeyHandlers | undefined
	grid: () => GridFocus | null
	/** How many photo results there are. */
	count: () => number
	openLoupe: (index: number) => void
	shortcuts: () => void
}

/** The loupe's keys that only look, so a result stays read-only until SEARCH-005. */
const LOOKING_KEYS: readonly HotkeyCommand[] = ['previous', 'next', 'up', 'down', 'first', 'last', 'grid', 'loupe', 'zoom', 'zoom-in', 'zoom-out', 'fullscreen', 'header', 'info', 'close', 'flag-buttons']
const GRID_MOVES: readonly FocusMove[] = ['previous', 'next', 'up', 'down', 'first', 'last']

/** The keys while the results or the loupe over them show, null while neither does (SEARCH-003.6, .7). */
export function searchHotkeys(targets: SearchKeyTargets): HotkeyHandlers | null {
	if (targets.overResults()) {
		const loupe = targets.loupe() ?? {}
		return { ...Object.fromEntries(LOOKING_KEYS.flatMap((key) => (loupe[key] === undefined ? [] : [[key, loupe[key]]]))), shortcuts: targets.shortcuts }
	}
	if (!targets.shown()) {
		return null
	}
	return {
		...Object.fromEntries(GRID_MOVES.map((move) => [move, () => void targets.grid()?.step(move)])),
		loupe: () => {
			if (targets.count() === 0) {
				return false
			}
			targets.openLoupe(targets.grid()?.focusedIndex() ?? 0)
			return true
		},
		shortcuts: targets.shortcuts,
	}
}
