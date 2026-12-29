// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowseAddress, SearchAddress } from '../logic/browse-address.ts'
import type { BrowsePosition } from '../logic/browse-position.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { FolderMode, PairingSettings, Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SearchOptions } from '../search/search-flow.ts'

import { computed, nextTick, ref, watch } from 'vue'
import { folderSetName } from '../folders/recent-text.ts'
import { BROWSE_VIEW } from '../logic/browse-preset.ts'
import { buildHierarchy, findLevel, scopeSums } from '../logic/folder-hierarchy.ts'
import { folderSetKey } from '../logic/folder-set.ts'
import { firstFolder, neighbourFolder, nextOpenFolder } from '../logic/library-tree.ts'
import { positionFileId } from '../logic/resume-position.ts'
import { isSectioned } from '../logic/subtree-sections.ts'
import { useSearch } from '../search/search-flow.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { onceTrue } from '../shared/once-true.ts'
import { folderGoneText, folderShownText, lastFolderGoneText } from './tree-text.ts'

/** The log text when a folder does not open. */
export const FOLDER_NOT_OPENED = 'Could not open the folder'

/** How far the folder tree is read: its first read or the scan runs, it is read, or it could not be (BROWSE-003.29, .30). */
export const FOLDER_TREE_READ = { READING: 'reading', READ: 'read', FAILED: 'failed' } as const
export type FolderTreeRead = typeof FOLDER_TREE_READ[keyof typeof FOLDER_TREE_READ]

/** The open folder and its neighbours for the end card; `next` null after the library's last folder, `previous` null before its first (BROWSE-003). */
export interface FolderEnd {
	readonly folder: string
	/** The open folder's path, whose parent the end card shows above the title. */
	readonly path?: string
	readonly previous: string | null
	/** The next folder in tree order that is not done; null when none is left (BROWSE-003.27). */
	readonly next: string | null
	/** Whether folders follow but every one is done, so the end says no open folder is left. */
	readonly restDone?: boolean
	/** Why a neighbour may be missing, the tree still being read or the read failed; absent once they are known. */
	readonly unread?: Exclude<FolderTreeRead, 'read'>
}

/** What the Browse folder tree reads from the app and asks of it. */
export interface BrowseTreeOptions {
	/** The library roots, none until the settings are read. */
	roots(): readonly string[]
	/** The folder summaries of *Folders* (FOLDERS-005). */
	rows(): readonly FolderRow[]
	/** How the first read of the summaries stands, and whether a scan of them failed. */
	read(): FolderTreeRead
	folderSet(): FolderSet | null
	pageView(): PageView
	setPageView(view: PageView): void
	/** Opens a folder set at the start of its grid, resetting the view to *Cull*; false when the switch asked instead. */
	openSet(set: FolderSet): Promise<boolean>
	/** Announces in the page's polite status region. */
	announce(text: string): void
	/** True while a library root is still being scanned. */
	scanning(): boolean
	/** Shows *Folders*, for *Browse* while the tree holds no folder. */
	showFolders(): void
	/** True once the tree is built from the finished summaries, or known to hold none. */
	ready(): boolean
	toast(text: string): void
	/** The stored Browse position (BROWSE-004). */
	stored(): Promise<BrowsePosition | null>
	/** The photo last focused in the folder during this visit (BROWSE-006.3). */
	focusOf(path: string): PictureId | null
	/** The pictures the grid shows. */
	pictures(): readonly Picture<{ readonly fileId: PictureId }>[]
	/** Focuses the grid's tile at the index and scrolls it into view. */
	reveal(index: number): Promise<void> | undefined
	openLoupeAt(fileId: PictureId): void
	/** Takes *Folders* off the open folder. */
	uncover?(): void
	/** The page's history, in which the search results have an entry of their own (BROWSE-006.6). */
	location?: SearchOptions['location']
	/** Closes the loupe of the folder an address leaves. */
	closeLoupe(): void
	/** How RAW and JPEG pair, which decides whether a large subtree lists by section. */
	folderMode(): FolderMode
	/** Opens a subtree over the picture limit by section (BROWSE-005); false when the switch asked instead. */
	openSections(node: FolderNode): Promise<boolean>
	/** Whether a folder set chosen elsewhere in the page is on its way to open. */
	opening(): boolean
	/** Writes what waits to be written, before a search asks the server (XMP-008.25). */
	flush(): Promise<void>
	/** Asks the server for one page of a search; the search endpoint without one. */
	fetchPage?: SearchOptions['fetchPage']
	/** How the found files pair into pictures, the open cull's. */
	pairing?(): PairingSettings
	/** The found photos that pass the filters, as the open cull narrows its own. */
	narrow?: SearchOptions['narrow']
}

/** The photo to show once the folder opens: focused in the grid or in the loupe. */
interface PendingPhoto {
	readonly fileId: PictureId
	readonly loupe: boolean
}

/** The folder tree of the cull page: built from the summaries, it opens the folder chosen in the view the page is in (BROWSE-001). */
export function useBrowseTree(options: BrowseTreeOptions) {
	const tree = computed(() => buildHierarchy(options.roots(), options.rows()))
	const shown = ref(true)
	/** Whether the tree shows as a drawer or bottom sheet below 1,000 px (BROWSE-001.6). */
	const drawerOpen = ref(false)
	/** The folder set the tree opens and what follows once it shows. */
	let pending: { key: string, view: PageView, text: string, photo: PendingPhoto | null } | null = null
	/** How many folders and addresses were asked for, so a wait for the scan sees a later choice. */
	const asked = ref(0)

	/** The open set's one folder, when the tree holds it. */
	const selected = computed(() => {
		const set = options.folderSet()
		const path = set?.paths.length === 1 ? set.paths[0]! : null
		return path !== null && findLevel(tree.value, path) !== null ? path : null
	})
	const includeSubfolders = computed(() => options.folderSet()?.subfolders ?? false)
	/** The open folder set's name, for the panel while the tree does not hold the set. */
	const openName = computed(() => {
		const set = options.folderSet()
		return set === null ? null : folderSetName(set)
	})

	/** Opens the folder at `path` in `view`, with or without its subfolders; false when the tree does not hold it or the switch asked instead. */
	async function open(path: string, subfolders: boolean, view: PageView, photo: PendingPhoto | null = null): Promise<boolean> {
		const node = findLevel(tree.value, path)
		if (node === null) {
			return false
		}
		asked.value++
		const set = { paths: [path], subfolders }
		pending = { key: folderSetKey(set), view, text: folderShownText(node.name, scopeSums(node, subfolders).photos), photo }
		return isSectioned(node, subfolders, options.folderMode()) ? options.openSections(node) : options.openSet(set)
	}

	/** Opens the folder and names the folder set asked for, which another open may have overtaken. */
	async function openNamed(path: string, subfolders: boolean, view: PageView, photo: PendingPhoto | null = null): Promise<FolderSet> {
		await open(path, subfolders, view, photo)
		return { paths: [path], subfolders }
	}

	/** Opens the folder and logs a failure, for a caller that waits for nothing. */
	const openAndLog = (path: string, subfolders: boolean, view: PageView, photo: PendingPhoto | null = null) => fireAndLog(open(path, subfolders, view, photo), FOLDER_NOT_OPENED)

	/** The next (`1`) or previous (`-1`) folder of the selected one, null without either. */
	const neighbour = (direction: 1 | -1) => (selected.value === null ? null : neighbourFolder(tree.value, selected.value, includeSubfolders.value, direction))

	/** The next folder in tree order that is not done, null when none is left. */
	const nextOpen = computed(() => (selected.value === null ? null : nextOpenFolder(tree.value, selected.value, includeSubfolders.value)))

	/** How far the tree can still grow: a running scan counts as reading. */
	const treeRead = (): FolderTreeRead => (options.read() === FOLDER_TREE_READ.READ && options.scanning() ? FOLDER_TREE_READ.READING : options.read())

	/** The end of an open folder the tree does not know yet; null where no root can hold it or the finished tree does not (LOUPE-001.3). */
	function unreadEnd(): FolderEnd | null {
		const set = options.folderSet()
		const path = set?.paths.length === 1 ? set.paths[0]! : null
		const read = treeRead()
		if (path === null || read === FOLDER_TREE_READ.READ || !options.roots().some((root) => path === root || path.startsWith(`${root}/`))) {
			return null
		}
		return { folder: path.slice(path.lastIndexOf('/') + 1), path, previous: null, next: null, unread: read }
	}

	const end = computed<FolderEnd | null>(() => {
		// A root is in the tree before any folder is read.
		if (selected.value === null || (options.read() !== FOLDER_TREE_READ.READ && options.rows().length === 0)) {
			return unreadEnd()
		}
		const nameOf = (path: string | null) => (path === null ? null : findLevel(tree.value, path)!.name)
		const known = { folder: findLevel(tree.value, selected.value)!.name, path: selected.value, previous: nameOf(neighbour(-1)), next: nameOf(nextOpen.value) }
		const read = treeRead()
		// Folders the scan has not reached may follow, so a partial tree has no last folder (BROWSE-003.31).
		if (known.next === null && read !== FOLDER_TREE_READ.READ) {
			return { ...known, unread: read }
		}
		return { ...known, restDone: known.next === null && neighbour(1) !== null }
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
		if (chosen.photo?.loupe === true) {
			options.openLoupeAt(chosen.photo.fileId)
		} else if (chosen.photo !== null) {
			focusFile(chosen.photo.fileId)
		}
	})

	/** Focuses the file's photo once the grid shows the folder; a gone photo leaves the grid's first focused (BROWSE-004.3). */
	function focusFile(fileId: PictureId) {
		fireAndLog(nextTick().then(() => {
			const index = options.pictures().findIndex((picture) => positionFileId(picture) === fileId)
			return index < 0 ? undefined : options.reveal(index)
		}), 'Could not focus the photo')
	}

	/** Opens a found folder in Browse, with the photo focused if given, also when it is the open one (SEARCH-003.8, .9). */
	function openFound(path: string, fileId?: PictureId) {
		const current = options.folderSet()
		if (fileId !== undefined && current !== null && folderSetKey(current) === folderSetKey({ paths: [path], subfolders: includeSubfolders.value })) {
			focusFile(fileId)
		} else {
			openAndLog(path, includeSubfolders.value, BROWSE_VIEW, fileId === undefined ? null : { fileId, loupe: false })
		}
	}

	/** Which folder was last chosen, here or elsewhere in the page. */
	function choice(): string {
		const set = options.folderSet()
		return `${asked.value} ${set === null ? '' : folderSetKey(set)}`
	}

	/** A check for a folder chosen from now on, whether already open or still on its way. */
	function watchChoice(): () => boolean {
		const before = choice()
		const wasOpening = options.opening()
		return () => choice() !== before || (!wasOpening && options.opening())
	}

	/** Resolves once `holds` answers true or a folder is chosen; false in that case. */
	async function unchosen(chosen: () => boolean, holds: () => boolean): Promise<boolean> {
		await onceTrue(() => chosen() || holds())
		return !chosen()
	}

	/** Whether the tree lacks `path` once a running scan can no longer add it (BROWSE-004.4); null when another folder was chosen meanwhile. */
	async function lacks(path: string, chosen: () => boolean): Promise<boolean | null> {
		const waited = await unchosen(chosen, () => findLevel(tree.value, path) !== null || !options.scanning())
		return waited ? findLevel(tree.value, path) === null : null
	}

	/** Opens the tree's first folder in the Browse view, with the toast when one is given, else *Folders* (BROWSE-004.5). */
	async function openFirst(gone: string | null): Promise<FolderSet | null> {
		const first = firstFolder(tree.value)
		if (first === null) {
			options.showFolders()
			return null
		}
		if (gone !== null) {
			options.toast(gone)
		}
		return openNamed(first, false, BROWSE_VIEW)
	}

	/** Opens the Browse position's folder, with its photo focused unless search results are to cover it (BROWSE-004.1, .3, .4). */
	async function openPosition(chosen: () => boolean, focused = true): Promise<FolderSet | null> {
		const position = await options.stored()
		if (chosen()) {
			return null
		}
		if (position === null) {
			return openFirst(null)
		}
		const gone = await lacks(position.path, chosen)
		if (gone !== false) {
			return gone === null ? null : openFirst(lastFolderGoneText())
		}
		return openNamed(position.path, position.subfolders, BROWSE_VIEW, position.fileId === null || !focused ? null : { fileId: position.fileId, loupe: false })
	}

	/** Opens what a Browse address names, the navigation's *Browse* for null, and resolves with the folder set asked for once it is open or cannot be (BROWSE-006.3, .7, .8, .10). */
	async function openAddress(address: BrowseAddress | null): Promise<FolderSet | null> {
		asked.value++
		const chosen = watchChoice()
		options.closeLoupe()
		if (!(await unchosen(chosen, options.ready))) {
			return null
		}
		if (address === null) {
			return openPosition(chosen)
		}
		const gone = await lacks(address.path, chosen)
		if (gone !== false) {
			return gone === null ? null : openFirst(folderGoneText())
		}
		const fileId = address.fileId ?? options.focusOf(address.path)
		return openNamed(address.path, address.subfolders, address.view, fileId === null ? null : { fileId, loupe: address.fileId !== null })
	}

	const search = useSearch({
		tree: () => tree.value,
		selected: () => selected.value,
		openFolder: (path, fileId) => openFound(path, fileId),
		pairing: options.pairing,
		narrow: options.narrow,
		roots: options.roots,
		scanning: options.scanning,
		announce: options.announce,
		flush: options.flush,
		fetchPage: options.fetchPage,
		location: options.location,
	})

	/** Opens the folder under the results of an address: the open one, else the one searched in or the Browse position. */
	async function openUnder(folder: string | null, chosen: () => boolean): Promise<FolderSet | null> {
		const open = options.folderSet()
		if (open !== null) {
			options.uncover?.()
			return open
		}
		return folder === null ? openPosition(chosen, false) : openNamed(folder, false, BROWSE_VIEW)
	}

	/** Shows the search an address names: the open one where it was left, else run again over a folder; a gone folder opens the first one instead (BROWSE-006.6, .17). */
	async function openSearch(address: SearchAddress): Promise<FolderSet | null> {
		options.closeLoupe()
		if (search.shows(address)) {
			options.uncover?.()
			search.showAgain()
			return options.folderSet()
		}
		asked.value++
		const chosen = watchChoice()
		if (!(await unchosen(chosen, options.ready))) {
			return null
		}
		const gone = address.folder === null ? false : await lacks(address.folder, chosen)
		if (gone !== false) {
			if (gone === null) {
				return null
			}
			search.clear()
			return openFirst(folderGoneText())
		}
		const under = await openUnder(address.folder, chosen)
		const open = options.folderSet()
		if (under !== null && open !== null && folderSetKey(open) === folderSetKey(under)) {
			search.openAt(address)
		}
		return under
	}

	/** Leaves the results for the folder entry Back or Forward reached, with the loupe over them (BROWSE-006.5, .6). */
	function leaveResults() {
		if (search.showing.value) {
			options.closeLoupe()
		}
		search.followFolder()
	}

	/** Shows the open folder again for its own entry, with the entry's photo in the loupe where the results covered it. */
	function reenter({ fileId }: Pick<BrowseAddress, 'fileId'>) {
		const covered = search.showing.value
		leaveResults()
		if (covered && fileId !== null) {
			options.openLoupeAt(fileId)
		}
	}

	return {
		tree,
		shown,
		selected,
		includeSubfolders,
		openName,
		/** Shows or hides the tree beside the grid. */
		toggle: () => (shown.value = !shown.value),
		drawerOpen,
		/** Opens the folder chosen in the tree, keeping the view, and closes the drawer (BROWSE-001.3, .5, .6); shown results stay behind the chip (BROWSE-006.18). */
		select(path: string) {
			drawerOpen.value = false
			search.putAside()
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
		/** Opens the next folder that is not done in the view the page is in; false when none is left (BROWSE-003.27). */
		async stepOpen(): Promise<boolean> {
			const path = nextOpen.value
			return path !== null && open(path, includeSubfolders.value, options.pageView())
		},
		/** Opens the selected folder again with or without its subfolders. */
		setIncludeSubfolders(on: boolean) {
			if (selected.value !== null) {
				openAndLog(selected.value, on, options.pageView())
			}
		},
		openAddress,
		openSearch,
		leaveResults,
		reenter,
		/** The navigation's *Browse*: the Browse position, else the tree's first folder, else *Folders* (BROWSE-004). */
		browse: () => fireAndLog(openAddress(null), 'Could not open Browse'),
		/** The search over the tree's folders; a found folder opens in Browse (SEARCH-001). */
		search,
		/** `/` on *Folders*: opens Browse with the search field focused (KEYS-001.14). */
		searchFromFolders() {
			fireAndLog(openAddress(null), 'Could not open Browse')
			search.openField()
		},
	}
}

/** The Browse folder tree as the app wires it. */
export type BrowseTreeFlow = ReturnType<typeof useBrowseTree>
