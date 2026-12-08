// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'

import { computed, ref, watch } from 'vue'
import { buildHierarchy, findLevel, scopeSums } from '../logic/folder-hierarchy.ts'
import { folderSetKey } from '../logic/folder-set.ts'
import { firstFolder, neighbourFolder } from '../logic/library-tree.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { folderShownText } from './tree-text.ts'

/** The log text when a folder does not open. */
export const FOLDER_NOT_OPENED = 'Could not open the folder'

/** The open folder and the next one for the end card; `next` null after the library's last folder (BROWSE-003). */
export interface FolderEnd {
	readonly folder: string
	readonly next: string | null
}

/** What the Browse folder tree reads from the app and asks of it. */
export interface BrowseTreeOptions {
	/** The library roots, none until the settings are read. */
	roots(): readonly string[]
	/** The folder summaries of *Folders* (FOLDERS-005). */
	rows(): readonly FolderRow[]
	folderSet(): FolderSet | null
	pageView(): PageView
	setPageView(view: PageView): void
	/** Opens a folder set at the start of its grid, resetting the view to *Cull*; false when the switch asked instead. */
	openSet(set: FolderSet): Promise<boolean>
	/** Announces in the page's polite status region. */
	announce(text: string): void
	/** Shows *Folders*, for *Browse* while the tree holds no folder. */
	showFolders(): void
}

/** The folder tree of the cull page: built from the summaries, it opens the folder chosen in the view the page is in (BROWSE-001). */
export function useBrowseTree(options: BrowseTreeOptions) {
	const tree = computed(() => buildHierarchy(options.roots(), options.rows()))
	const shown = ref(true)
	/** Whether the tree shows as a drawer or bottom sheet below 1,000 px (BROWSE-001.6). */
	const drawerOpen = ref(false)
	/** The folder set the tree opens and what follows once it shows. */
	let pending: { key: string, view: PageView, text: string } | null = null

	/** The open set's one folder, when the tree holds it. */
	const selected = computed(() => {
		const set = options.folderSet()
		const path = set?.paths.length === 1 ? set.paths[0]! : null
		return path !== null && findLevel(tree.value, path) !== null ? path : null
	})
	const includeSubfolders = computed(() => options.folderSet()?.subfolders ?? false)

	/** Opens the folder at `path` in `view`, with or without its subfolders; false when the tree does not hold it or the switch asked instead. */
	async function open(path: string, subfolders: boolean, view: PageView): Promise<boolean> {
		const node = findLevel(tree.value, path)
		if (node === null) {
			return false
		}
		const set = { paths: [path], subfolders }
		pending = { key: folderSetKey(set), view, text: folderShownText(node.name, scopeSums(node, subfolders).photos) }
		return options.openSet(set)
	}

	/** Opens the folder and logs a failure, for a caller that waits for nothing. */
	const openAndLog = (path: string, subfolders: boolean, view: PageView) => fireAndLog(open(path, subfolders, view), FOLDER_NOT_OPENED)

	/** The next (`1`) or previous (`-1`) folder of the selected one, null without either. */
	const neighbour = (direction: 1 | -1) => (selected.value === null ? null : neighbourFolder(tree.value, selected.value, includeSubfolders.value, direction))

	const end = computed<FolderEnd | null>(() => {
		if (selected.value === null) {
			return null
		}
		const next = neighbour(1)
		return { folder: findLevel(tree.value, selected.value)!.name, next: next === null ? null : findLevel(tree.value, next)!.name }
	})

	// The open resets the view; the one the page was in goes back on once the folder shows.
	watch(options.folderSet, (set) => {
		const chosen = pending
		pending = null
		if (set === null || chosen === null || chosen.key !== folderSetKey(set)) {
			return
		}
		options.setPageView(chosen.view)
		options.announce(chosen.text)
	})

	return {
		tree,
		shown,
		selected,
		includeSubfolders,
		/** Shows or hides the tree beside the grid. */
		toggle: () => (shown.value = !shown.value),
		drawerOpen,
		/** Opens the folder chosen in the tree, keeping the view, and closes the drawer (BROWSE-001.3, .5, .6). */
		select(path: string) {
			drawerOpen.value = false
			openAndLog(path, includeSubfolders.value, options.pageView())
		},
		/** Shows the tree as a drawer or bottom sheet. */
		openDrawer: () => (drawerOpen.value = true),
		/** Closes the drawer without opening a folder. */
		closeDrawer: () => (drawerOpen.value = false),
		end,
		/** Opens the next or previous folder in the view the page is in; false when there is none (BROWSE-003.5). */
		async step(direction: 1 | -1): Promise<boolean> {
			const path = neighbour(direction)
			return path !== null && open(path, includeSubfolders.value, options.pageView())
		},
		/** Opens the selected folder again with or without its subfolders. */
		setIncludeSubfolders(on: boolean) {
			if (selected.value !== null) {
				openAndLog(selected.value, on, options.pageView())
			}
		},
		/** The navigation's *Browse*: the tree's first folder in the Browse view, else *Folders* (BROWSE-004.5). */
		browse() {
			const first = firstFolder(tree.value)
			if (first === null) {
				options.showFolders()
			} else {
				openAndLog(first, false, 'browse')
			}
		},
	}
}

/** The Browse folder tree as the app wires it. */
export type BrowseTreeFlow = ReturnType<typeof useBrowseTree>
