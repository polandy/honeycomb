// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from './decision.ts'
import type { ImmichEntry } from './immich-asset.ts'
import type { FailedState } from './immich-connections.ts'
import type { RequestFilters } from './immich-filters.ts'
import type { DecisionFilters } from './picture-filter.ts'

import { assetDecision } from './immich-asset.ts'
import { matchesDecision } from './picture-filter.ts'

/** The asset a first page starts at, for the resume position (IMMICH-002.34). */
export interface ListingAnchor {
	readonly assetId: string
	readonly takenAt: number
}

/** What one page is asked with (ADR 0044); a `null` cursor asks the first page, from `from` when given. */
export interface AssetsRequest {
	readonly filters: RequestFilters
	readonly cursor: string | null
	readonly size: number
	readonly from?: ListingAnchor
	/** The album the listing is a slice of; the library sends none (ADR 0077). */
	readonly albumId?: string
}

/** One page of the listing (ADR 0044); a cursor is `null` at the end it names. */
export interface Page {
	readonly entries: readonly ImmichEntry[]
	readonly nextCursor: string | null
	readonly previousCursor: string | null
}

/** One end of the loaded entries: where paging goes on. */
export type PageEnd = 'next' | 'previous'

/** Whether a page is being asked at an end, or the last ask failed and waits for *Try again*. */
export type PageState = 'idle' | 'loading' | 'failed'

/** The pages loaded so far, as one run of entries, and how each end goes on. */
export interface PagedList {
	readonly entries: readonly ImmichEntry[]
	/** Whether the first page arrived; before it, the cursors mean nothing. */
	readonly started: boolean
	readonly nextCursor: string | null
	readonly previousCursor: string | null
	readonly next: PageState
	readonly previous: PageState
	/** The connection state the last failed page named, null when it named none (IMMICH-002.19). */
	readonly failure: FailedState | null
}

/** A position in the loupe, `null` while newer pages are not loaded and the offset is unknown (IMMICH-002.27). */
export interface LoupeCounter {
	readonly position: number | null
	readonly total: number
}

/** How close to the last loaded entry the loupe asks for the next page (IMMICH-002.9). */
export const LOUPE_AHEAD = 12

/** A listing before its first page. */
export const EMPTY_LIST: PagedList = { entries: [], started: false, nextCursor: null, previousCursor: null, next: 'idle', previous: 'idle', failure: null }

/** Whether to ask the next page: the first one, or the last shown entry is within `ahead` of the last loaded one. */
export function wantsNext(list: PagedList, lastShown: number, ahead: number): boolean {
	if (list.next !== 'idle') {
		return false
	}
	return !list.started || (list.nextCursor !== null && list.entries.length - 1 - lastShown < ahead)
}

/** Whether to ask the previous page: the first shown entry is within the loupe's reach of the first loaded one. */
export function wantsPrevious(list: PagedList, firstShown: number): boolean {
	return list.previous === 'idle' && list.previousCursor !== null && firstShown < LOUPE_AHEAD
}

/** The list once a page was asked at the end. */
export function pageAsked(list: PagedList, end: PageEnd): PagedList {
	return { ...list, [end]: 'loading' }
}

/** The list once the asked page failed with the state; the cursor stays, so *Try again* asks it again (IMMICH-002.19). */
export function pageFailed(list: PagedList, end: PageEnd, failure: FailedState | null): PagedList {
	return { ...list, [end]: 'failed', failure }
}

/** The list with the page added at its end, each asset once. */
export function pageArrived(list: PagedList, end: PageEnd, page: Page): PagedList {
	const held = new Set(list.entries.map((entry) => entry.assetId))
	const fresh = page.entries.filter((entry) => !held.has(entry.assetId))
	if (end === 'previous') {
		return { ...list, entries: [...fresh, ...list.entries], previousCursor: page.previousCursor, previous: 'idle' }
	}
	return {
		...list,
		entries: [...list.entries, ...fresh],
		started: true,
		nextCursor: page.nextCursor,
		previousCursor: list.started ? list.previousCursor : page.previousCursor,
		next: 'idle',
	}
}

/** The list with the entry of the same asset swapped, e.g. after a decision. */
export function replaceEntry(list: PagedList, entry: ImmichEntry): PagedList {
	return { ...list, entries: list.entries.map((held) => held.assetId === entry.assetId ? entry : held) }
}

/** The list without the entries whose decision, by asset id or else the entry's own, the filters refuse (IMMICH-002.28). */
export function shownList(list: PagedList, decided: ReadonlyMap<string, Decision>, filters: DecisionFilters): PagedList {
	return { ...list, entries: list.entries.filter((entry) => matchesDecision(decided.get(entry.assetId) ?? assetDecision(entry), filters)) }
}

/** The loupe's *k / N* for the loaded entry at `index`, against the server's total. */
export function loupeCounter(list: PagedList, index: number, total: number): LoupeCounter {
	return { position: list.previousCursor === null ? index + 1 : null, total }
}
