// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { QueueProgress } from '../logic/delete-queue.ts'
import type { FolderState } from './delete-job-phase.ts'
import type { DeletePhase } from './delete-job-text.ts'

import { folderState } from './delete-job-phase.ts'
import { countText, folderCause, folderName, heldBackNote, movedSizeText, panelTitle, partialNote, runningNote, stayedNote } from './delete-job-text.ts'

/** One folder row of the panel. */
export interface FolderRow {
	readonly name: string
	readonly count: string
	readonly done: number
	readonly failed: number
	readonly total: number
	readonly state: FolderState
	readonly cause: string
}

/** What the panel shows. */
export interface DeletePanel {
	readonly title: string
	readonly count: string
	readonly moved: string
	readonly timeLeft: string
	readonly note: string
	/** How many photos stayed in place because they changed or vanished meanwhile (DELETE-005.13) or *Stop* came before them (DELETE-005.27), or empty. */
	readonly stayed: string
	readonly folders: readonly FolderRow[]
	readonly problems: readonly string[]
}

/** A file the trash bin would not keep, as the warning names it. */
export interface UnkeptName {
	readonly name: string
	readonly reason: string
}

/** What the panel shows in a phase: counts, notes and one row per folder (DELETE-005.24, .29). */
export function deletePanel(phase: DeletePhase | null, progress: QueueProgress, ended: boolean, timeLeft: string, current: string, problems: readonly string[]): DeletePanel {
	return {
		title: panelTitle(phase ?? 'checking'),
		count: countText(progress.done, progress.total),
		moved: movedSizeText(progress.files, progress.bytes),
		timeLeft: ended ? '' : timeLeft,
		note: phase === 'partial' ? partialNote(progress.failed) : (ended ? '' : runningNote()),
		stayed: ended ? [stayedNote(progress.skipped - progress.heldBack), heldBackNote(progress.heldBack)].filter((note) => note !== '').join(' ') : '',
		folders: progress.folders.map((folder) => ({
			name: folderName(folder.folder),
			count: `${folder.done} of ${folder.total}`,
			done: folder.done,
			failed: folder.failed,
			total: folder.total,
			state: folderState(folder.done, folder.failed, folder.total, folder.folder === current),
			cause: folderCause(folder.reasons),
		})),
		problems,
	}
}
