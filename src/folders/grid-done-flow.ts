// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from '../logic/folder-row.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { GridDoneState } from '../logic/grid-done.ts'

import { computed, ref, watch } from 'vue'
import { nextSuggested } from '../logic/folder-list.ts'
import { gridDoneRow, gridDoneState } from '../logic/grid-done.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** What the grid offers for its folder: the row, its state, the cull's figures and the next suggested folder. */
export interface GridDoneOffer {
	readonly row: FolderRow
	readonly state: GridDoneState
	readonly undecided: number
	readonly total: number
	readonly next: FolderRow | null
}

/** What *Mark done* in the grid needs of the cull and the list. */
export interface GridDoneOptions {
	folderSet(): FolderSet | null
	/** The rows of *Folders*; empty until read. */
	rows(): readonly FolderRow[]
	progress(): { readonly decided: number, readonly total: number }
	/** Whether the picture cap cut the set. */
	cut(): boolean
	markDone(row: FolderRow, photos: number, undecided: number): Promise<void>
	reopen(row: FolderRow): Promise<void>
	/** Culls a folder as the list does. */
	cull(set: FolderSet): void
}

/** *Mark done*, the all-decided banner, *Reopen* and *Open next folder* in the grid (FOLDERS-008.15 to .21). */
export function useGridDone(options: GridDoneOptions) {
	/** Whether *Not yet* hid the banner; any folder set opened shows it again. */
	const dismissed = ref(false)
	watch(options.folderSet, () => {
		dismissed.value = false
	})

	const offer = computed<GridDoneOffer | null>(() => {
		const { decided, total } = options.progress()
		const rows = options.rows()
		const row = gridDoneRow({ set: options.folderSet(), rows, cut: options.cut(), total })
		if (row === null) {
			return null
		}
		const undecided = total - decided
		return { row, state: gridDoneState(row, undecided), undecided, total, next: nextSuggested(rows, row.fileId) }
	})

	const prompt = computed(() => offer.value?.state === 'complete' && !dismissed.value)

	/** Marks the folder done with the cull's photos. */
	async function markDone(): Promise<void> {
		const current = offer.value
		if (current !== null) {
			await options.markDone(current.row, current.total, current.undecided)
		}
	}

	/** Reopens the done folder. */
	async function reopen(): Promise<void> {
		const current = offer.value
		if (current !== null) {
			await options.reopen(current.row)
		}
	}

	/** Hides the banner until a folder set opens again. */
	function notYet() {
		dismissed.value = true
	}

	/** Culls the next suggested folder. */
	function openNext() {
		const next = offer.value?.next ?? null
		if (next !== null) {
			options.cull({ paths: [next.path], subfolders: false })
		}
	}

	return {
		offer,
		prompt,
		markDone: () => fireAndLog(markDone(), 'Could not mark the folder done'),
		reopen: () => fireAndLog(reopen(), 'Could not reopen the folder'),
		notYet,
		openNext,
	}
}

/** *Mark done* in the grid, as the app wires it. */
export type GridDone = ReturnType<typeof useGridDone>
