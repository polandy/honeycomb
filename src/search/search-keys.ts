// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FilterKeyTargets, GridCoreTargets } from '../grid/grid-hotkeys.ts'
import type { HotkeyCommand } from '../logic/hotkeys.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'

import { chosenAt, filterHotkeys, gridCoreHotkeys } from '../grid/grid-hotkeys.ts'

/** What the keys over the search results act on. */
export interface SearchKeyTargets extends GridCoreTargets<Picture<ListingEntry>>, FilterKeyTargets {
	/** Whether the results grid shows. */
	shown: () => boolean
	/** Whether the loupe shows the results. */
	overResults: () => boolean
	loupe: () => HotkeyHandlers | undefined
	openTags: (chosen: readonly Picture<ListingEntry>[]) => boolean
	undo: () => void
	redo: () => void
	shortcuts: () => void
	search: { escape: () => boolean, openField: () => void }
}

/** The loupe's keys over the results: looking and deciding, none that changes a file (SEARCH-005.5, .6). */
const LOUPE_KEYS: readonly (HotkeyCommand | 'decide')[] = ['previous', 'next', 'up', 'down', 'first', 'last', 'grid', 'loupe', 'zoom', 'zoom-in', 'zoom-out', 'fullscreen', 'header', 'info', 'close', 'flag-buttons', 'decide', 'tag']

/** The keys while the results or the loupe over them show, null while neither does (SEARCH-003.6, .7, SEARCH-005.1). */
export function searchHotkeys(targets: SearchKeyTargets): HotkeyHandlers | null {
	const shared = { undo: targets.undo, redo: targets.redo, shortcuts: targets.shortcuts }
	if (targets.overResults()) {
		const loupe = targets.loupe() ?? {}
		return { ...Object.fromEntries(LOUPE_KEYS.flatMap((key) => (loupe[key] === undefined ? [] : [[key, loupe[key]]]))), ...shared }
	}
	if (!targets.shown()) {
		return null
	}
	const core = gridCoreHotkeys(targets)
	return {
		...core,
		...filterHotkeys(targets, core.close),
		search: targets.search.openField,
		tag: () => targets.openTags(chosenAt(targets, targets.grid()?.focusedIndex() ?? 0)),
		...shared,
	}
}
