// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { LISTING_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

/** A photo whose base name matches, with its files (SEARCH-004). */
export interface SearchMatch {
	readonly root: string
	/** The user path of the folder holding it. */
	readonly folder: string
	readonly name: string
	readonly files: readonly ListingEntry[]
}

/** A folder the search skipped, with `unavailable` or `not-readable`. */
export interface UnreadableFolder {
	readonly path: string
	readonly reason: string
}

/** One answered page of a search run. */
export interface SearchPage {
	readonly matches: readonly SearchMatch[]
	/** The photos the page looked at, matching or not. */
	readonly scanned: number
	/** The last folder the page read. */
	readonly folder: string
	/** Where the next page starts, null after the last. */
	readonly nextCursor: string | null
	readonly unreadable: readonly UnreadableFolder[]
}

/** What one page is asked for: the query, the scope (no root: every library root) and the cursor (none: the start). */
export interface SearchPageRequest {
	readonly q: string
	readonly root: string | null
	readonly path: string | null
	readonly cursor: string | null
}

/** An HTTP GET: axios' in the app, a fake in tests. */
export type HttpGet = (url: string, config: { params: Record<string, string>, signal: AbortSignal }) => Promise<{ data: unknown }>

/** Asks the search endpoint for one page (SEARCH-004); `signal` aborts it. */
export async function searchPage(request: SearchPageRequest, signal: AbortSignal, get: HttpGet = (url, config) => axios.get<unknown>(url, config), schedule: Schedule = browserSchedule): Promise<SearchPage> {
	const params = Object.fromEntries(Object.entries(request).filter((entry): entry is [string, string] => entry[1] !== null))
	const { data } = await withTimeout((timeout) => get(generateUrl(`${API}/search`), { params, signal: AbortSignal.any([timeout, signal]) }), LISTING_TIMEOUT_MS, schedule)
	if (!isRecord(data) || !Array.isArray(data.matches) || typeof data.scanned !== 'number' || typeof data.folder !== 'string'
		|| !(typeof data.nextCursor === 'string' || data.nextCursor === null) || !Array.isArray(data.unreadable)) {
		throw new ApiResponseError('The search answered without matches, scanned, folder, nextCursor and unreadable; check the server\'s version.')
	}
	const matches = data.matches as SearchMatch[] // cast: the server's shape, checked as an array above
	const unreadable = data.unreadable as UnreadableFolder[] // cast: the server's shape, checked as an array above
	return { matches, scanned: data.scanned, folder: data.folder, nextCursor: data.nextCursor, unreadable }
}
