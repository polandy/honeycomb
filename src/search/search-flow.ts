// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SearchPage, SearchPageRequest } from '../api/search.ts'
import type { GridPlace } from '../grid/photo-grid-props.ts'
import type { SearchAddress } from '../logic/browse-address.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { PairingSettings, Picture } from '../logic/pairing.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { EntryApi } from './search-entries.ts'
import type { SearchTarget } from './search-run.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { searchPage } from '../api/search.ts'
import { useSelectionMode } from '../grid/selection-mode.ts'
import { BROWSE_VIEW, presetFilters } from '../logic/browse-preset.ts'
import { findLevel, scopeSums } from '../logic/folder-hierarchy.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../logic/pairing.ts'
import { positionFileId } from '../logic/resume-position.ts'
import { rootOf } from '../logic/search-order.ts'
import { FOLDER_ROWS, folderMatches, SEARCH_DEBOUNCE_MS, SEARCH_MIN_CHARS, searchWords } from '../logic/search-query.ts'
import { resultAccess, resultPairing } from '../logic/search-results.ts'
import { useFilterChoice } from '../settings/filter-choice.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'
import { ANNOUNCE_STEP_PERCENT, announcedStep } from '../shared/feedback.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { useSearchEntries } from './search-entries.ts'
import { useSearchRun } from './search-run.ts'
import { quarterText, searchStatus } from './search-text.ts'

/** Where a search looks: the whole library or the folder selected in the tree (SEARCH-001.3). */
const SEARCH_SCOPE = { LIBRARY: 'library', FOLDER: 'folder' } as const
export type SearchScope = typeof SEARCH_SCOPE[keyof typeof SEARCH_SCOPE]

/** What the search reads from the Browse tree and asks of it. */
export interface SearchOptions {
	tree(): readonly FolderNode[]
	/** The folder selected in the tree, null without one. */
	selected(): string | null
	/** Opens a found folder in Browse, with the photo `fileId` focused if given. */
	openFolder(path: string, fileId?: PictureId): void
	/** How the found files pair into pictures. */
	pairing?: (() => PairingSettings) | undefined
	/** The found photos that pass the filters; every one without it (SEARCH-003.5). */
	narrow?: ((found: readonly Picture<ListingEntry>[], filters: Filters) => readonly Picture<ListingEntry>[]) | undefined
	/** The library roots in their order. */
	roots(): readonly string[]
	/** True while a library root is still being scanned, so the total is not final (SEARCH-002.2). */
	scanning(): boolean
	/** Announces in the page's polite status region. */
	announce(text: string): void
	/** Writes what waits to be written, before a run asks the server (XMP-008.25). */
	flush?(): Promise<void>
	/** The page's history, in which the results have an entry of their own (BROWSE-006.6). */
	location?: EntryApi | undefined
	schedule?: Schedule
	now?: () => number
	fetchPage?: ((request: SearchPageRequest, signal: AbortSignal) => Promise<SearchPage>) | undefined
}

/** The step of the quarter announcements that is the end, announced by the end's line instead. */
const LAST_STEP = 100 / ANNOUNCE_STEP_PERCENT

/** The search of the Browse view: the field's text, the scope, and the folders found in the browser (SEARCH-001). */
export function useSearch(options: SearchOptions) {
	const schedule = options.schedule ?? browserSchedule
	const fetchPage = options.fetchPage ?? ((request, signal) => searchPage(request, signal))
	/** Settles once what waited when the last run started is written; null without writes. */
	let written: Promise<void> | null = null
	const run = useSearchRun({
		fetchPage: (request, signal) => (written === null
			? fetchPage(request, signal)
			: written.then(() => {
					signal.throwIfAborted()
					return fetchPage(request, signal)
				})),
		now: options.now ?? (() => performance.now()),
		roots: options.roots,
	})
	const text = ref('')
	const scope = ref<SearchScope>(SEARCH_SCOPE.LIBRARY)
	/** The text the shown results are for, empty while the search is closed. */
	const query = ref('')
	const fieldOpen = ref(false)
	/** Set by `/` until the field has taken the focus (KEYS-001.14). */
	const focusAsked = ref(false)
	const allFolders = ref(false)
	/** Whether a found folder shows in place of the results, which stay with the *← Results* chip (SEARCH-003.9). */
	const away = ref(false)
	/** Where the results grid was left, to take back when they show again. */
	const place = shallowRef<GridPlace>(null)
	/** Whether the phone field was open when a found folder took the results' place. */
	let fieldWasOpen = false
	const pair = resultPairing()
	let cancelStart: (() => void) | null = null

	const open = computed(() => query.value !== '')
	/** Whether the results show, not a found folder. */
	const showing = computed(() => open.value && !away.value)
	const pictures = computed<readonly Picture<ListingEntry>[]>(() => pair(run.matches.value, options.pairing?.() ?? DEFAULT_PAIRING_SETTINGS))
	const access = computed(() => resultAccess(run.matches.value))
	/** The filters over the photo results, apart from the open folder's; no chip is pressed at first, as in *Browse*. */
	const filterChoice = useFilterChoice(() => presetFilters(BROWSE_VIEW))
	const filtered = computed(() => (filterChoice.activeFilters.value === 0 ? pictures.value : options.narrow?.(pictures.value, filterChoice.filters.value) ?? pictures.value))
	const selection = useSelectionMode(() => filtered.value, query)
	const short = computed(() => text.value.trim().length < SEARCH_MIN_CHARS)
	const stale = computed(() => open.value && (text.value.trim() !== query.value || run.waiting.value))
	/** The folder that was open when the search opened; a folder opened from its results does not change *This folder*. */
	const openedIn = ref<string | null>(null)
	const scopePath = computed(() => openedIn.value ?? options.selected())
	const folderScope = computed(() => scopePath.value !== null)
	/** The folder *This folder* searches. */
	const scopeNode = computed(() => (scopePath.value === null ? null : findLevel(options.tree(), scopePath.value)))
	const entries = useSearchEntries(options.location)
	/** What the address of the shown results names, null while they do not show (BROWSE-006.2). */
	const address = computed<SearchAddress | null>(() => (showing.value ? { query: query.value, folder: scope.value === SEARCH_SCOPE.FOLDER ? scopePath.value : null } : null))
	const folderName = computed(() => scopeNode.value?.name ?? null)
	const folders = computed(() => {
		if (!open.value) {
			return []
		}
		const words = searchWords(query.value)
		if (scope.value === SEARCH_SCOPE.LIBRARY) {
			return folderMatches(options.tree(), null, words)
		}
		return scopeNode.value === null ? [] : folderMatches(options.tree(), scopeNode.value, words)
	})
	const shownFolders = computed(() => (allFolders.value ? folders.value : folders.value.slice(0, FOLDER_ROWS)))
	/** The photos the scope holds, what the run counts against. */
	const total = computed(() => {
		if (scope.value === SEARCH_SCOPE.FOLDER) {
			return scopeNode.value === null ? 0 : scopeSums(scopeNode.value, true).photos
		}
		return options.tree().reduce((sum, node) => sum + scopeSums(node, true).photos, 0)
	})
	const status = computed(() => ({
		state: run.state.value,
		...searchStatus({
			state: run.state.value,
			query: query.value,
			scanned: run.scanned.value,
			total: total.value,
			approximate: options.scanning(),
			photos: run.matches.value.length,
			folders: folders.value.length,
			elapsedMs: run.elapsedMs.value,
			folder: run.folder.value,
			unreadable: run.unreadable.value,
		}),
	}))
	const empty = computed(() => run.state.value === 'done' && run.matches.value.length === 0 && folders.value.length === 0)
	/** The quarter last announced for this query, so Stop and *Search the rest* do not repeat one. */
	let announcedQuarter = 0

	watch(run.serial, () => options.announce(t('honeycomb', 'Searching')), { flush: 'sync' })
	watch(run.state, (state) => {
		if (state !== 'idle' && state !== 'running') {
			options.announce(status.value.first)
		}
	}, { flush: 'sync' })
	// After the page's photos are counted in, and not at the end, whose line says it.
	watch(() => announcedStep(run.scanned.value, total.value), (step) => {
		if (run.state.value === 'running' && step > announcedQuarter && step < LAST_STEP) {
			announcedQuarter = step
			options.announce(quarterText(step * ANNOUNCE_STEP_PERCENT, run.matches.value.length, folders.value.length))
		}
	})

	/** Where the run looks: every root, or the selected folder in its root (SEARCH-001.3). */
	function target(): SearchTarget {
		const folder = scopePath.value
		if (scope.value === SEARCH_SCOPE.LIBRARY || folder === null) {
			return { root: null, path: null }
		}
		const root = rootOf(options.roots(), folder)
		return { root, path: folder === root ? null : folder }
	}

	/** Runs the query in the scope, aborting the run in flight (SEARCH-002.10). */
	function runQuery() {
		announcedQuarter = 0
		written = options.flush?.().catch((error: unknown) => logger.error('Could not write the decisions before the search', { error })) ?? null
		run.start(query.value, target())
	}

	/** Aborts the run and forgets its results, their filters and where they were left. */
	function closeRun() {
		run.cancel()
		filterChoice.reset()
		entries.forget()
		openedIn.value = null
		run.matches.value = []
		comeBack()
	}

	/** Shows the results again in place of a found folder. */
	function comeBack() {
		away.value = false
		place.value = null
	}

	/** Puts the shown results aside behind the *← Results* chip. */
	function putAside() {
		if (!showing.value) {
			return
		}
		away.value = true
		fieldWasOpen = fieldOpen.value
		// The phone field takes the first row alone; folded away, the row shows the folder and the chip.
		fieldOpen.value = false
	}

	/** Shows the results where they were left. */
	function showAgain() {
		if (away.value) {
			away.value = false
			fieldOpen.value = fieldWasOpen
		}
	}

	/** Puts the results aside and opens a folder in Browse. */
	function leave(path: string, fileId?: PictureId) {
		putAside()
		if (fileId === undefined) {
			options.openFolder(path)
		} else {
			options.openFolder(path, fileId)
		}
	}

	/** Drops the start still waiting for the quiet after a keystroke. */
	function dropStart() {
		cancelStart?.()
		cancelStart = null
	}

	/** Starts the search for the field's text, if it is long enough. */
	function start() {
		dropStart()
		if (short.value) {
			run.cancel()
			return
		}
		if (!showing.value) {
			openedIn.value = options.selected()
			entries.forget()
		}
		query.value = text.value.trim()
		allFolders.value = false
		comeBack()
		runQuery()
	}

	/** Closes the search and empties the field. */
	function clear() {
		dropStart()
		text.value = ''
		query.value = ''
		fieldOpen.value = false
		focusAsked.value = false
		closeRun()
	}

	/** Runs the search an address names, in place of an open one (BROWSE-006.17). */
	function openAt({ query: named, folder }: SearchAddress) {
		dropStart()
		closeRun()
		openedIn.value = folder ?? options.selected()
		scope.value = folder === null ? SEARCH_SCOPE.LIBRARY : SEARCH_SCOPE.FOLDER
		text.value = named
		query.value = named
		allFolders.value = false
		fieldOpen.value = true
		runQuery()
	}

	/** Searches the query in `next` again while the search is open (SEARCH-001.4). */
	function setScope(next: SearchScope) {
		scope.value = next
		allFolders.value = false
		if (open.value) {
			runQuery()
		}
	}

	return {
		text,
		scope,
		query,
		open,
		short,
		stale,
		folders,
		shownFolders,
		folderScope,
		folderName,
		fieldOpen,
		focusAsked,
		/** The strip's state and lines (SEARCH-002). */
		status,
		/** The photos found, in walk order. */
		photos: run.matches,
		/** The photos found, paired into pictures in walk order (SEARCH-003.2). */
		pictures,
		/** The found pictures that pass the filters, which the grid and the loupe show (SEARCH-003.5). */
		filtered,
		/** The results as the loupe pages through them. */
		paged: { found: () => pictures.value, filtered: () => filtered.value },
		filterChoice,
		/** The permissions of the results' folders (SEARCH-005.4). */
		access,
		/** Selection mode over the results, ended by a new query (GRID-003.21). */
		selection,
		away,
		showing,
		place,
		unreadable: run.unreadable,
		/** The run ended with nothing found (SEARCH-002.4). */
		empty,
		/** Takes a keystroke: closes on an empty field, else starts 250 ms after the last one (SEARCH-001.6, .11). */
		setText(value: string) {
			text.value = value
			dropStart()
			if (value.trim() === '') {
				query.value = ''
				closeRun()
			} else if (short.value) {
				run.cancel()
			} else {
				cancelStart = schedule(start, SEARCH_DEBOUNCE_MS)
			}
		},
		/** Enter: starts at once (SEARCH-001.11). */
		submit: start,
		setScope,
		/** *Search the whole library* from the empty state (SEARCH-002.4). */
		searchLibrary: () => setScope(SEARCH_SCOPE.LIBRARY),
		stop: run.stop,
		rest: run.rest,
		retry: run.retry,
		/** Esc: stops a running search, else closes an open one; false when there was neither (SEARCH-002.5, SEARCH-003.11). */
		escape() {
			if (run.state.value === 'running') {
				run.stop()
				return true
			}
			if (!open.value && text.value === '' && !fieldOpen.value) {
				return false
			}
			clear()
			return true
		},
		/** *Show all {n} folders* (SEARCH-003.1). */
		showAllFolders: () => (allFolders.value = true),
		/** The phone's magnifier: turns the first toolbar row into the field (SEARCH-001.2). */
		openField() {
			fieldOpen.value = true
			focusAsked.value = true
		},
		/** The field took the focus `/` asked for. */
		fieldFocused: () => (focusAsked.value = false),
		clear,
		/** Opens a found folder in Browse; the run goes on and the results wait behind the chip (SEARCH-003.9). */
		openFolder: (path: string) => leave(path),
		/** *Show in folder*: opens the result's folder with it focused (SEARCH-003.8). */
		showInFolder: (picture: Picture<ListingEntry>) => leave(picture.folder, positionFileId(picture)),
		address,
		/** Notes the shown history entry as the results' (BROWSE-006.6). */
		written: entries.written,
		/** Whether the open search is the one the address names. */
		shows: ({ query: named, folder }: SearchAddress) => open.value && query.value === named && (scope.value === SEARCH_SCOPE.FOLDER ? scopePath.value : null) === folder,
		openAt,
		putAside,
		showAgain,
		/** Follows Back or Forward to a folder's entry: the results stay behind the chip for one after them, else the search closes (BROWSE-006.5, .6). */
		followFolder() {
			if (entries.follows()) {
				putAside()
			} else if (open.value) {
				clear()
			}
		},
		/** The *← Results* chip: the same step as browser Back where the results are the entry before, else shows them (BROWSE-006.6). */
		back: () => void (entries.stepBack() || showAgain()),
	}
}

/** The search as the Browse tree wires it. */
export type SearchFlow = ReturnType<typeof useSearch>
