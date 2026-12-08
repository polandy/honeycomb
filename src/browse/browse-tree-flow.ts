// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { FolderMode } from '../logic/pairing.ts'

import { computed, ref, watch } from 'vue'
import { buildHierarchy, findLevel, scopeSums } from '../logic/folder-hierarchy.ts'
import { folderSetKey } from '../logic/folder-set.ts'
import { firstFolder } from '../logic/library-tree.ts'
import { isSectioned } from '../logic/subtree-sections.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { folderShownText } from './tree-text.ts'

/** What the Browse folder tree reads from the app and asks of it. */
export interface BrowseTreeOptions {
	/** The library roots, none until the settings are read. */
	roots(): readonly string[]
	/** The folder summaries of *Folders* (FOLDERS-005). */
	rows(): readonly FolderRow[]
	folderSet(): FolderSet | null
	pageView(): PageView
	setPageView(view: PageView): void
	/** Opens a folder set at the start of its grid; it resets the view to *Cull*. */
	openSet(set: FolderSet): Promise<void>
	/** Announces in the page's polite status region. */
	announce(text: string): void
	/** Shows *Folders*, for *Browse* while the tree holds no folder. */
	showFolders(): void
	/** How RAW and JPEG pair, which decides whether a large subtree lists by section. */
	folderMode(): FolderMode
	/** Opens a subtree over the picture limit by section (BROWSE-005). */
	openSections(node: FolderNode): void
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

	/** Opens the folder at `path` in `view`, with or without its subfolders. */
	function open(path: string, subfolders: boolean, view: PageView) {
		const node = findLevel(tree.value, path)
		if (node === null) {
			return
		}
		const set = { paths: [path], subfolders }
		pending = { key: folderSetKey(set), view, text: folderShownText(node.name, scopeSums(node, subfolders).photos) }
		if (isSectioned(node, subfolders, options.folderMode())) {
			options.openSections(node)
		} else {
			fireAndLog(options.openSet(set), 'Could not open the folder')
		}
	}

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
			open(path, includeSubfolders.value, options.pageView())
		},
		/** Shows the tree as a drawer or bottom sheet. */
		openDrawer: () => (drawerOpen.value = true),
		/** Closes the drawer without opening a folder. */
		closeDrawer: () => (drawerOpen.value = false),
		/** Opens the selected folder again with or without its subfolders. */
		setIncludeSubfolders(on: boolean) {
			if (selected.value !== null) {
				open(selected.value, on, options.pageView())
			}
		},
		/** The navigation's *Browse*: the tree's first folder in the Browse view, else *Folders* (BROWSE-004.5). */
		browse() {
			const first = firstFolder(tree.value)
			if (first === null) {
				options.showFolders()
			} else {
				open(first, false, 'browse')
			}
		},
	}
}

/** The Browse folder tree as the app wires it. */
export type BrowseTreeFlow = ReturnType<typeof useBrowseTree>
