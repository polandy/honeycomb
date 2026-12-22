// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from './browse-preset.ts'

import { BROWSE_VIEW, CULL_VIEW } from './browse-preset.ts'

/** The entry does nothing. */
export const NO_ACTION = 'none'
/** The entry switches the open folder set. */
export const SWITCH_ENTRY = 'switch-here'
/** The entry opens its view's target. */
export const OPEN_ENTRY = 'open'
/** The word names where the entry leads. */
export const TARGET_WORD = 'target'

/** What the page shows, as far as the view entries of the navigation care (BROWSE-002). */
export interface ModePage {
	/** Whether the source is Nextcloud, the only one with views. */
	readonly nextcloud: boolean
	readonly folderOpen: boolean
	/** Whether *Folders* or a page of its own covers the cull page. */
	readonly away: boolean
	/** Whether search results take the grid's place. */
	readonly searching: boolean
	/** Whether the loupe's group view shows, which decides nothing. */
	readonly groupView: boolean
	readonly pageView: PageView
}

/** What pressing a view's entry does: nothing, switch in place, or open the view's target. */
export type EntryAction = typeof NO_ACTION | typeof SWITCH_ENTRY | typeof OPEN_ENTRY

/** The quiet second word of an entry: it switches here, or it opens the named target. */
export type EntryWord = { readonly kind: typeof SWITCH_ENTRY } | { readonly kind: typeof TARGET_WORD, readonly name: string } | null

/** The other view. */
export function otherView(view: PageView): PageView {
	return view === BROWSE_VIEW ? CULL_VIEW : BROWSE_VIEW
}

/** The view the page shows, which the navigation marks; null where it shows none (BROWSE-002.15). */
export function shownMode({ nextcloud, folderOpen, away, searching, groupView, pageView }: ModePage): PageView | null {
	if (!nextcloud || !folderOpen || away || groupView) {
		return null
	}
	return searching ? BROWSE_VIEW : pageView
}

/** Whether a view's entry or `V` switches the open folder set in place (BROWSE-002.2). */
export function switchesInPlace({ nextcloud, folderOpen, away, searching }: ModePage): boolean {
	return nextcloud && folderOpen && !away && !searching
}

/** What the entry of a view does on this page (BROWSE-002.2, .14). */
export function entryAction(page: ModePage, entry: PageView): EntryAction {
	if (!switchesInPlace(page)) {
		return OPEN_ENTRY
	}
	return entry === page.pageView ? NO_ACTION : SWITCH_ENTRY
}

/** What the entry of a view says beside its name, `target` naming where it leads from elsewhere (BROWSE-002.16). */
export function entryWord(page: ModePage, entry: PageView, target: string | null): EntryWord {
	const action = entryAction(page, entry)
	if (action === OPEN_ENTRY) {
		return target === null ? null : { kind: TARGET_WORD, name: target }
	}
	return action === SWITCH_ENTRY ? { kind: SWITCH_ENTRY } : null
}
