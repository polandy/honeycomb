// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { PageView } from '../logic/browse-preset.ts'
import type { CountState } from '../logic/decision.ts'
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { Filters } from '../logic/picture-filter.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { OnPageHide } from '../shared/page-hide.ts'
import type { FolderDoneApi, FolderDoneOptions } from './folder-done.ts'
import type { FoldersOptions, LibraryApi } from './folders.ts'

import { computed, onScopeDispose, watch } from 'vue'
import { isRateable } from '../logic/folder-row.ts'
import { folderSetKey } from '../logic/folder-set.ts'
import { continuePosition } from '../logic/recent.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { useFolderDone } from './folder-done.ts'
import { useFolders } from './folders.ts'

/** The flag filter of *Cull new*: the photos not yet decided (FOLDERS-008.7). */
const NEW_FLAGS: Filters['flags'] = new Set(['unflagged'])

/** How the *Folders* screen opens and leaves culls in the app. */
export interface FoldersHomeOptions extends FoldersOptions {
	toastError(message: string): void
	/** The open cull's folder set. */
	folderSet(): FolderSet | null
	/** Whether a folder set is being listed to open. */
	listing(): boolean
	positionOf(set: FolderSet): ResumePosition | null
	/** The stored positions, the most recent first, with the counts *Recent* shows (DECISIONS-002.24). */
	positions(): readonly (ResumePosition & { readonly count?: CountState | undefined })[]
	/** Opens a folder set at its stored position, as *Recent* does. */
	openPosition(position: ResumePosition): void
	/** Opens a folder set at the start of its grid. */
	openSet(set: FolderSet): Promise<void>
	/** Stores the roots the setup chose (FOLDERS-007.5). */
	saveRoots(roots: string[]): void
	/** Whether the rows of *Folders* cover their subtrees, as saved per user (FOLDERS-009.5). */
	includeSubfolders(): boolean
	setIncludeSubfolders(on: boolean): void
	/** Whether *All* hides the done rows, as saved per user (FOLDERS-002). */
	hideDone(): boolean
	setHideDone(on: boolean): void
	/** The current time in Unix seconds; it sets the progress card's month. */
	now(): number
	toast: FolderDoneOptions['toast']
	/** Sets the open cull's flag filter. */
	setFlags(flags: Filters['flags']): void
	/** Shows the open cull in the view, with its flag filter. */
	setPageView(view: PageView): void
	/** Opens the move dialog on every picture of the open cull (MOVE-005.1). */
	moveAll(): void
	/** Opens the loupe of the open cull at its first undecided photo (FOLDERS-007.26). */
	openFirstUndecided(): void
	/** Hands the list's rows to the open cull, which takes the done folders from them (FOLDERS-006.19). */
	shareRows(rows: () => readonly FolderRow[], settled: () => boolean, failed: () => boolean): void
	/** Reads the stored positions again. */
	refreshPositions(): void
	/** Runs `run` each time the page shows again, which reads the counts again (DECISIONS-002.25). */
	onPageShow?: OnPageHide
}

/** What the list does once the cull it opened shows: nothing, the new photos' filter, the move dialog, the loupe or the Browse view. */
type Then = 'none' | 'new' | 'move' | 'undecided' | 'browse'

/** The list as the start screen: culls opened from it offer *Back to folders* (FOLDERS-007.13 to .16). */
export function useFoldersHome(api: LibraryApi & FolderDoneApi, options: FoldersHomeOptions) {
	const folders = useFolders(api, options)
	options.shareRows(() => folders.rows.value, () => folders.settled.value, () => folders.failed.value)
	const done = useFolderDone(api, { setDone: folders.setDone, toast: options.toast, toastError: options.toastError })
	/** The key of the folder set the list opened, null for one opened elsewhere. */
	let culled: string | null = null
	/** What the cull the list opens does once it shows. */
	let then: Then = 'none'

	/** The folder set culled last that has undecided photos. */
	const last = computed(() => continuePosition(options.positions()))

	/** Reads the positions and, once the cull's decisions are written, the rows again, so a count decided elsewhere shows (DECISIONS-002.25). */
	function refreshCounts() {
		options.refreshPositions()
		fireAndLog(options.flush().catch((error: unknown) => logger.error('Could not write the decisions before the counts were read again', { error })).then(folders.refreshQuietly), 'Could not read the counts again')
	}
	const stopShow = options.onPageShow?.(refreshCounts)
	if (stopShow !== undefined) {
		onScopeDispose(stopShow, true)
	}

	/** Culls one folder from the list, at its stored position when it has one. */
	function cull(set: FolderSet) {
		open(set, 'none')
	}

	/** Culls a done folder's new photos: the folder with the flag filter *Unflagged* (FOLDERS-008.7). */
	function cullNew(set: FolderSet) {
		open(set, 'new')
	}

	/** Moves a folder: its grid from the start, with the move dialog on every picture (MOVE-005.12). */
	function moveFolder(set: FolderSet) {
		open(set, 'move')
	}

	/** Shows a folder in the Browse view from its start (FOLDERS-007.32). */
	function browse(set: FolderSet) {
		open(set, 'browse', true)
	}

	/** Continues the folder set culled last: its grid, then the loupe at the first undecided photo (FOLDERS-007.26). */
	function continueLast() {
		const position = last.value
		if (position !== null) {
			open(position.folderSet, 'undecided', true)
		}
	}

	/** Opens the folder set from the list, then does `next` once it shows. */
	function open(set: FolderSet, next: Then, fromStart = false) {
		culled = folderSetKey(set)
		then = next
		folders.leave(true)
		const position = next === 'move' || fromStart ? null : options.positionOf(set)
		if (position === null) {
			fireAndLog(options.openSet(set), 'Could not open the folder set')
		} else {
			options.openPosition(position)
		}
	}

	/** Hides the list for a cull opening elsewhere, keeping whether the list opened the cull. */
	const hide = () => folders.leave(folders.fromList.value)
	watch(options.listing, (listing) => listing && hide())

	// Any folder set opened hides the list; only the one the list opened keeps *Back to folders*.
	watch(options.folderSet, (set) => {
		if (set === null) {
			return
		}
		const fromList = culled === folderSetKey(set)
		if (!fromList) {
			culled = null
		}
		folders.leave(fromList)
		// The open reset the filters; the new photos' filter goes on after it.
		if (fromList && then === 'new') {
			options.setFlags(NEW_FLAGS)
		}
		if (fromList && then === 'move') {
			options.moveAll()
		}
		if (fromList && then === 'undecided') {
			options.openFirstUndecided()
		}
		if (fromList && then === 'browse') {
			options.setPageView('browse')
		}
		then = 'none'
	})

	/** The row the open cull may mark done on *Cull finished*: one folder without subfolders, rateable and open (FOLDERS-008.8). */
	const finishing = computed(() => {
		const set = options.folderSet()
		if (set === null || set.subfolders || set.paths.length !== 1) {
			return null
		}
		const row = folders.rows.value.find((each) => each.path === set.paths[0])
		return row !== undefined && isRateable(row) && row.done === null ? row : null
	})

	/** Marks the finished cull's folder done, then runs `after` on it if it is done; a cull from the list goes back to it. */
	async function markFinished(after?: (row: FolderRow) => Promise<void>): Promise<void> {
		const row = finishing.value
		if (row === null) {
			return
		}
		await done.markDone(row)
		if (after !== undefined && folders.rows.value.some((each) => each.fileId === row.fileId && each.done !== null)) {
			await after(row)
		}
		if (folders.fromList.value) {
			await folders.show()
		}
	}

	return {
		...folders,
		/** The library roots; none until the settings are read. */
		roots: computed(() => options.roots() ?? []),
		cull,
		cullNew,
		moveFolder,
		browse,
		last,
		continueLast,
		refreshCounts,
		hide,
		/** Marks a folder of the list done; the toast names its undecided photos (FOLDERS-008.2). */
		markDone: (row: FolderRow) => done.markDone(row, row.photos, row.undecided),
		reopen: done.reopen,
		markAllDone: done.markAllDone,
		reopenAll: done.reopenAll,
		changed: done.changed,
		marking: done.marking,
		finishing,
		markFinished,
		back: () => fireAndLog(folders.show(), 'Could not show the folders'),
		saveRoots: options.saveRoots,
		includeSubfolders: computed(() => options.includeSubfolders()),
		setIncludeSubfolders: options.setIncludeSubfolders,
		hideDone: computed(() => options.hideDone()),
		setHideDone: options.setHideDone,
		now: options.now,
	}
}

/** The list as the start screen, as the app wires it. */
export type FoldersHome = ReturnType<typeof useFoldersHome>
