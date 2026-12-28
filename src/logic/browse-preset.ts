// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { Filters } from './picture-filter.ts'

import { DEFAULT_FILTERS } from './picture-filter.ts'

/** The two views of the cull page (ADR 0092). */
export type PageView = 'browse' | 'cull'

/** The view that only shows photos, without deciding. */
export const BROWSE_VIEW: PageView = 'browse'

/** The view that decides. */
export const CULL_VIEW: PageView = 'cull'

/** What a view sets and allows (BROWSE-002). */
export interface ViewPreset {
	/** The flag filter the view opens with. */
	readonly flags: ReadonlySet<Flag>
	/** Whether a decision in the loupe goes on to the next undecided photo, with *Auto-advance* on. */
	readonly autoAdvance: boolean
	/** Whether a vertical swipe in the loupe decides. */
	readonly swipeDecides: boolean
	/** Whether deciding the last photo opens *Cull finished*. */
	readonly finishes: boolean
}

/** Browse shows every photo and stays on it; Cull hides the rejected and moves on. */
export const VIEW_PRESETS: Readonly<Record<PageView, ViewPreset>> = {
	browse: { flags: new Set(), autoAdvance: false, swipeDecides: false, finishes: false },
	cull: { flags: DEFAULT_FILTERS.flags, autoAdvance: true, swipeDecides: true, finishes: true },
}

/** The filters a view opens with and *Clear filters* goes back to. */
export function presetFilters(view: PageView): Filters {
	return { ...DEFAULT_FILTERS, flags: VIEW_PRESETS[view].flags }
}

/** The photo that keeps the focus after a switch: itself while shown, else the next shown of its folder, else the previous one, else the nearest shown at all (BROWSE-002.3). */
export function switchedFocus<P extends { readonly folder: string }>(ordered: readonly P[], shown: readonly P[], focused: P): P | null {
	const kept = new Set(shown)
	if (kept.has(focused)) {
		return focused
	}
	const at = ordered.indexOf(focused)
	const after = ordered.slice(at + 1)
	const before = ordered.slice(0, Math.max(0, at))
	const sameFolder = (picture: P) => picture.folder === focused.folder && kept.has(picture)
	const any = (picture: P) => kept.has(picture)
	return after.find(sameFolder) ?? before.findLast(sameFolder) ?? after.find(any) ?? before.findLast(any) ?? null
}
