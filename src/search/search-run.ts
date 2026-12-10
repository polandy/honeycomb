// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SearchMatch, SearchPage, SearchPageRequest, UnreadableFolder } from '../api/search.ts'

import { ref, shallowRef } from 'vue'
import { mergeAtFolders, rootOf } from '../logic/search-order.ts'
import { SEARCH_PHOTO_CAP } from '../logic/search-query.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** Where a run searches: every library root (no root), one root, or one folder below it. */
export interface SearchTarget {
	readonly root: string | null
	readonly path: string | null
}

/** A run's state: before it, running, or one of its ends (SEARCH-002). */
export type SearchRunState = 'idle' | 'running' | 'done' | 'stopped' | 'partial' | 'failed' | 'capped'

/** What a run asks the server and reads the time from. */
export interface SearchRunOptions {
	fetchPage(request: SearchPageRequest, signal: AbortSignal): Promise<SearchPage>
	now(): number
	/** The library roots in their order, for placing the folders tried again. */
	roots(): readonly string[]
}

/** A start still to search and the cursor to go on from. */
interface Leg extends SearchTarget {
	cursor: string | null
}

/** The search run: asks page after page, stops, goes on, tries again, and keeps what it found (SEARCH-002). */
export function useSearchRun(options: SearchRunOptions) {
	const state = ref<SearchRunState>('idle')
	const matches = shallowRef<readonly SearchMatch[]>([])
	const scanned = ref(0)
	const folder = ref('')
	const unreadable = shallowRef<readonly UnreadableFolder[]>([])
	const elapsedMs = ref(0)
	/** A new query's first page has not answered yet; the results shown are the old ones. */
	const waiting = ref(false)
	/** Counts up whenever the run (re)starts asking. */
	const serial = ref(0)
	let query = ''
	let legs: Leg[] = []
	/** The results of the folders tried again, merged once the run ends; null outside a Try again. */
	let added: SearchMatch[] | null = null
	let retrying = false
	let controller = new AbortController()
	let startedAt = 0

	/** Aborts the request in flight; its answer is ignored. */
	function abort() {
		controller.abort()
		controller = new AbortController()
	}

	/**
	 *
	 */
	function end(next: Exclude<SearchRunState, 'idle' | 'running'>) {
		elapsedMs.value += options.now() - startedAt
		if (added !== null) {
			matches.value = mergeAtFolders(matches.value, added, options.roots())
			added = null
		}
		if (legs.length === 0) {
			retrying = false
		}
		state.value = next
	}

	/**
	 *
	 */
	function take(page: SearchPage) {
		if (waiting.value) {
			matches.value = []
			waiting.value = false
		}
		scanned.value += page.scanned
		folder.value = page.folder
		if (page.unreadable.length > 0) {
			unreadable.value = [...unreadable.value, ...page.unreadable]
		}
		const room = SEARCH_PHOTO_CAP - matches.value.length - (added?.length ?? 0)
		const found = page.matches.slice(0, room)
		if (added === null) {
			matches.value = [...matches.value, ...found]
		} else {
			added.push(...found)
		}
		return page.matches.length >= room
	}

	/** Asks the pages of the legs one after the other until they end, fail or are aborted. */
	async function ask() {
		const { signal } = controller
		serial.value++
		state.value = 'running'
		startedAt = options.now()
		added = retrying ? [] : null
		while (legs.length > 0) {
			const leg = legs[0]!
			let page: SearchPage
			try {
				page = await options.fetchPage({ q: query, root: leg.root, path: leg.path, cursor: leg.cursor }, signal)
			} catch (error) {
				if (!signal.aborted) {
					logger.error('Could not search', { error })
					end('failed')
				}
				return
			}
			if (signal.aborted) {
				return
			}
			const capped = take(page)
			leg.cursor = page.nextCursor
			if (page.nextCursor === null) {
				legs.shift()
			}
			if (capped) {
				legs = []
				end('capped')
				return
			}
		}
		end(unreadable.value.length > 0 ? 'partial' : 'done')
	}

	/** Asks without awaiting; a defect, not a failed request, is logged. */
	function askAndLog() {
		fireAndLog(ask(), 'The search run broke')
	}

	return {
		state,
		matches,
		scanned,
		folder,
		unreadable,
		elapsedMs,
		waiting,
		serial,
		/** Runs `q` in `target`, aborting the run in flight; its results stay until the first page answers (SEARCH-002.10). */
		start(q: string, target: SearchTarget) {
			abort()
			query = q
			legs = [{ ...target, cursor: null }]
			retrying = false
			waiting.value = matches.value.length > 0
			if (!waiting.value) {
				matches.value = []
			}
			scanned.value = 0
			folder.value = ''
			unreadable.value = []
			elapsedMs.value = 0
			askAndLog()
		},
		/** Stop: aborts the request in flight and asks for no further page (SEARCH-002.5). */
		stop() {
			if (state.value !== 'running') {
				return
			}
			abort()
			if (waiting.value) {
				matches.value = []
				waiting.value = false
			}
			end('stopped')
		},
		/** *Search the rest*: goes on from the last answered page's cursor (SEARCH-002.6). */
		rest() {
			if (state.value === 'stopped') {
				askAndLog()
			}
		},
		/** *Try again*: the same cursor after a failure, exactly the unreadable folders after a partial end (SEARCH-002.7, .8). */
		retry() {
			if (state.value === 'partial') {
				const roots = options.roots()
				legs = unreadable.value.map(({ path }) => {
					const root = rootOf(roots, path)
					return { root, path: path === root ? null : path, cursor: null }
				})
				unreadable.value = []
				retrying = true
				askAndLog()
			} else if (state.value === 'failed') {
				askAndLog()
			}
		},
		/** Aborts the run without an end, keeping its results. */
		cancel() {
			abort()
			waiting.value = false
			state.value = 'idle'
		},
	}
}
