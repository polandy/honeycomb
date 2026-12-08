// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { Schedule } from '../logic/long-press.ts'

import { computed, ref } from 'vue'
import { findLevel } from '../logic/folder-hierarchy.ts'
import { FOLDER_ROWS, folderMatches, SEARCH_DEBOUNCE_MS, SEARCH_MIN_CHARS, searchWords } from '../logic/search-query.ts'
import { browserSchedule } from '../shared/browser-schedule.ts'

/** Where a search looks: the whole library or the folder selected in the tree (SEARCH-001.3). */
export type SearchScope = 'library' | 'folder'

/** What the search reads from the Browse tree and asks of it. */
export interface SearchOptions {
	tree(): readonly FolderNode[]
	/** The folder selected in the tree, null without one. */
	selected(): string | null
	/** Opens a found folder in Browse. */
	openFolder(path: string): void
	schedule?: Schedule
}

/** The search of the Browse view: the field's text, the scope, and the folders found in the browser (SEARCH-001). */
export function useSearch(options: SearchOptions) {
	const schedule = options.schedule ?? browserSchedule
	const text = ref('')
	const scope = ref<SearchScope>('library')
	/** The text the shown results are for, empty while the search is closed. */
	const query = ref('')
	const fieldOpen = ref(false)
	const allFolders = ref(false)
	let cancelStart: (() => void) | null = null

	const open = computed(() => query.value !== '')
	const short = computed(() => text.value.trim().length < SEARCH_MIN_CHARS)
	const stale = computed(() => open.value && text.value.trim() !== query.value)
	const folderScope = computed(() => options.selected() !== null)
	/** The folder *This folder* searches. */
	const scopeNode = computed(() => {
		const selected = options.selected()
		return selected === null ? null : findLevel(options.tree(), selected)
	})
	const folderName = computed(() => scopeNode.value?.name ?? null)
	const folders = computed(() => {
		if (!open.value) {
			return []
		}
		const words = searchWords(query.value)
		if (scope.value === 'library') {
			return folderMatches(options.tree(), null, words)
		}
		return scopeNode.value === null ? [] : folderMatches(options.tree(), scopeNode.value, words)
	})
	const shownFolders = computed(() => (allFolders.value ? folders.value : folders.value.slice(0, FOLDER_ROWS)))

	/** Drops the start still waiting for the quiet after a keystroke. */
	function dropStart() {
		cancelStart?.()
		cancelStart = null
	}

	/** Starts the search for the field's text, if it is long enough. */
	function start() {
		dropStart()
		if (!short.value) {
			query.value = text.value.trim()
			allFolders.value = false
		}
	}

	/** Closes the search and empties the field. */
	function clear() {
		dropStart()
		text.value = ''
		query.value = ''
		fieldOpen.value = false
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
		/** Takes a keystroke: closes on an empty field, else starts 250 ms after the last one (SEARCH-001.6, .11). */
		setText(value: string) {
			text.value = value
			dropStart()
			if (value.trim() === '') {
				query.value = ''
			} else if (!short.value) {
				cancelStart = schedule(start, SEARCH_DEBOUNCE_MS)
			}
		},
		/** Enter: starts at once (SEARCH-001.11). */
		submit: start,
		/** Searches again in `next` (SEARCH-001.4). */
		setScope(next: SearchScope) {
			scope.value = next
			allFolders.value = false
		},
		/** *Show all {n} folders* (SEARCH-003.1). */
		showAllFolders: () => (allFolders.value = true),
		/** The phone's magnifier: turns the first toolbar row into the field (SEARCH-001.2). */
		openField: () => (fieldOpen.value = true),
		clear,
		/** Opens a found folder in Browse and closes the search. */
		openFolder(path: string) {
			clear()
			options.openFolder(path)
		},
	}
}

/** The search as the Browse tree wires it. */
export type SearchFlow = ReturnType<typeof useSearch>
