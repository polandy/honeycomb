import type { PageView } from '../logic/browse-preset.ts'
import type { FolderNode } from '../logic/folder-hierarchy.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { EndDoneOffer, GridDoneOffer } from '../logic/grid-done.ts'

import { computed, ref, watch } from 'vue'
import { BROWSE_VIEW } from '../logic/browse-preset.ts'
import { findLevel, scopeSums, subtreeState } from '../logic/folder-hierarchy.ts'
import { gridDoneRow, gridDoneState } from '../logic/grid-done.ts'
import { nextOpenFolder } from '../logic/library-tree.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { doneText, subtreeDoneText } from './folders-text.ts'

/** What *Mark done* in the grid needs of the cull and the list. */
export interface GridDoneOptions {
	folderSet(): FolderSet | null
	/** The rows of *Folders*; empty until read. */
	rows(): readonly FolderRow[]
	progress(): { readonly decided: number, readonly total: number }
	/** Whether the picture cap cut the set. */
	cut(): boolean
	/** The folders whose *Mark done* write runs. */
	marking(): ReadonlySet<number>
	markDone(row: FolderRow, photos: number, undecided: number): Promise<void>
	reopen(row: FolderRow): Promise<void>
	/** The folder tree of Browse. */
	tree(): readonly FolderNode[]
	/** Marks every rateable folder of the subtree done (FOLDERS-009.11). */
	markAllDone(node: FolderNode): Promise<void>
	reopenAll(node: FolderNode): Promise<void>
	/** Culls a folder as the list does. */
	cull(set: FolderSet): void
	/** Opens the next folder of the tree (BROWSE-003). */
	step(): void
	/** The page's view; Browse offers nothing to mark done (FOLDERS-008.35). */
	pageView(): PageView
}

/** *Mark done*, the all-decided banner, *Reopen* and *Open next folder* in the grid (FOLDERS-008.15 to .21), and at a folder's end (BROWSE-003.9 to .14). */
export function useGridDone(options: GridDoneOptions) {
	/** Whether *Not yet* hid the banner; any folder set opened shows it again. */
	const dismissed = ref(false)
	watch(options.folderSet, () => {
		dismissed.value = false
	})

	/** The next folder of the tree that is not done, the one the end card offers too (BROWSE-003.27). */
	function nextOpenRow(row: FolderRow): FolderRow | null {
		const path = nextOpenFolder(options.tree(), row.path, options.folderSet()?.subfolders ?? false)
		return path === null ? null : findLevel(options.tree(), path)!.row
	}

	/** The open folder's done state in any view, for display only; nothing is offered from it. */
	const folderOffer = computed<GridDoneOffer | null>(() => {
		const { decided, total } = options.progress()
		const rows = options.rows()
		const row = gridDoneRow({ set: options.folderSet(), rows, cut: options.cut(), total })
		if (row === null) {
			return null
		}
		const undecided = total - decided
		return { row, state: gridDoneState(row, undecided), undecided, total, next: nextOpenRow(row) }
	})
	/** What *Mark done* offers: nothing in Browse (FOLDERS-008.35). */
	const offer = computed(() => (options.pageView() === BROWSE_VIEW ? null : folderOffer.value))

	/** The one folder with its subfolders the end card and end row may mark done as a whole (BROWSE-003.16); null elsewhere. */
	const subtree = computed(() => {
		const set = options.folderSet()
		const node = options.pageView() !== BROWSE_VIEW && set !== null && set.subfolders && set.paths.length === 1 && !options.cut() ? findLevel(options.tree(), set.paths[0]!) : null
		if (node === null) {
			return null
		}
		const sums = scopeSums(node, true)
		const state = subtreeState(sums)
		return state === 'open' || state === 'complete' || state === 'done' ? { node, state, rateable: sums.rateable } : null
	})

	/** The done state the end card and end row show: the grid's for one folder, the subtree's for one with subfolders. */
	const endOffer = computed<EndDoneOffer | null>(() => {
		const current = offer.value
		if (current !== null) {
			return { state: current.state, doneLine: doneText(current.row) }
		}
		const whole = subtree.value
		return whole && { state: whole.state === 'done' ? 'done' : 'open', doneLine: whole.state === 'done' ? subtreeDoneText(whole.rateable) : null }
	})

	const prompt = computed(() => offer.value?.state === 'complete' && !dismissed.value)
	/** Whether the subtree's batch write runs. */
	const batching = ref(false)
	/** Whether the folder's *Mark done* write runs. */
	const busy = computed(() => (offer.value !== null && options.marking().has(offer.value.row.fileId)) || batching.value)

	/** Marks the folder done with the cull's photos. */
	async function markDone(): Promise<void> {
		const current = offer.value
		if (current !== null) {
			await options.markDone(current.row, current.total, current.undecided)
		} else {
			await markSubtree()
		}
	}

	/** Marks the subtree done in one write; a second press while it runs sends nothing. */
	async function markSubtree(): Promise<void> {
		const whole = subtree.value
		if (whole === null || whole.state === 'done' || batching.value) {
			return
		}
		batching.value = true
		try {
			await options.markAllDone(whole.node)
		} finally {
			batching.value = false
		}
	}

	/** Marks the folder done, then opens the next folder of the tree once the write took and the folder is still open; a done folder only steps. */
	async function markDoneAndStep(): Promise<void> {
		const current = offer.value
		if (current === null) {
			await markSubtreeAndStep()
			return
		}
		if (current.state !== 'done') {
			await options.markDone(current.row, current.total, current.undecided)
			const after = offer.value
			if (after?.row.fileId !== current.row.fileId || after.state !== 'done') {
				return
			}
		}
		options.step()
	}

	/** Marks the subtree done, then steps once every folder of it is done; a done subtree only steps. */
	async function markSubtreeAndStep(): Promise<void> {
		const whole = subtree.value
		if (whole === null) {
			return
		}
		await markSubtree()
		if (subtree.value?.node.path === whole.node.path && subtree.value.state === 'done') {
			options.step()
		}
	}

	/** Reopens the done folder, or every folder of the done subtree. */
	async function reopen(): Promise<void> {
		const current = offer.value
		if (current !== null) {
			await options.reopen(current.row)
		} else if (subtree.value?.state === 'done') {
			await options.reopenAll(subtree.value.node)
		}
	}

	/** Hides the banner until a folder set opens again. */
	function notYet() {
		dismissed.value = true
	}

	/** Culls the next folder that is not done. */
	function openNext() {
		const next = offer.value?.next ?? null
		if (next !== null) {
			options.cull({ paths: [next.path], subfolders: false })
		}
	}

	return {
		offer,
		folderState: computed(() => folderOffer.value?.state ?? null),
		endOffer,
		prompt,
		busy,
		markDone: () => fireAndLog(markDone(), 'Could not mark the folder done'),
		markDoneAndStep: () => fireAndLog(markDoneAndStep(), 'Could not mark the folder done'),
		reopen: () => fireAndLog(reopen(), 'Could not reopen the folder'),
		notYet,
		openNext,
	}
}

/** *Mark done* in the grid, as the app wires it. */
export type GridDone = ReturnType<typeof useGridDone>
