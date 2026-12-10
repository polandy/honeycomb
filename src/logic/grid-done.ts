import type { FolderRow } from './folder-row.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from './folder-set.ts'

import { isRateable } from './folder-row.ts'

/** Where the grid's folder stands: photos undecided, every photo decided, or marked done. */
export type GridDoneState = 'open' | 'complete' | 'done'

/** What the grid offers for its folder: the row, its state, the cull's figures and the next suggested folder. */
export interface GridDoneOffer {
	readonly row: FolderRow
	readonly state: GridDoneState
	readonly undecided: number
	readonly total: number
	readonly next: FolderRow | null
}

/** What the end card and the end row show of the open folder's done state: the state and the line of a done one (BROWSE-003). */
export interface EndDoneOffer {
	readonly state: GridDoneState
	readonly doneLine: string | null
}

/** The open cull as far as *Mark done* in the grid needs it. */
export interface GridDoneCull {
	readonly set: FolderSet | null
	readonly rows: readonly FolderRow[]
	/** Whether the picture cap cut the set. */
	readonly cut: boolean
	readonly total: number
}

/** The row the grid may mark done or reopen: one rateable folder without subfolders, uncut and with photos (FOLDERS-008.19). */
export function gridDoneRow(cull: GridDoneCull): FolderRow | null {
	const { set } = cull
	if (set === null || set.subfolders || set.paths.length !== 1 || cull.cut || cull.total === 0) {
		return null
	}
	const row = cull.rows.find((each) => each.path === set.paths[0])
	return row !== undefined && isRateable(row) ? row : null
}

/** The state of the grid's folder with `undecided` photos left. */
export function gridDoneState(row: FolderRow, undecided: number): GridDoneState {
	if (row.done !== null) {
		return 'done'
	}
	return undecided === 0 ? 'complete' : 'open'
}
