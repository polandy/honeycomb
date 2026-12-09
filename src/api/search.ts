// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { joinPath } from '../logic/move-plan.ts'
import { LISTING_TIMEOUT_MS, withTimeout } from '../logic/timed-request.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

/** A found file as the endpoint answers it: by name in its match's folder (SEARCH-004). */
interface FoundFile {
	readonly fileId: number
	readonly name: string
	readonly mime: string
	readonly size: number
	readonly mtime: number
	readonly etag: string
	/** Its flag row, null without one (SEARCH-004.14). */
	readonly flag?: ListingEntry['flag']
	readonly keepRaw?: boolean | null
	readonly flagUpdated?: number | null
	readonly sidecarEtag?: string | null
}

/** A photo whose base name matches, with its files (SEARCH-004). */
export interface SearchMatch {
	readonly root: string
	/** The user path of the folder holding it. */
	readonly folder: string
	/** The user's permissions on that folder, which gate a decision on it (SEARCH-004.14). */
	readonly permissions: number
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
	const found = data.matches as (Omit<SearchMatch, 'files'> & { files: FoundFile[] })[] // cast: the server's shape, checked as an array above
	const matches = found.map((match) => ({ ...match, files: match.files.map((file) => listingOf(match.folder, file)) }))
	const unreadable = data.unreadable as UnreadableFolder[] // cast: the server's shape, checked as an array above
	return { matches, scanned: data.scanned, folder: data.folder, nextCursor: data.nextCursor, unreadable }
}

/** The found file as a listing entry in `folder` with its flag row; the search reads no EXIF or hash, so they are unknown. */
function listingOf(folder: string, { fileId, name, mime, size, mtime, etag, flag, keepRaw, flagUpdated, sidecarEtag }: FoundFile): ListingEntry {
	return { fileId, path: joinPath(folder, name), mime, size, mtime, etag, captureTime: null, orientation: null, width: null, height: null, camera: null, visualHash: null, quality: null, exposure: null, flag: flag ?? null, keepRaw: keepRaw ?? null, flagUpdated: flagUpdated ?? null, sidecarEtag: sidecarEtag ?? null }
}
