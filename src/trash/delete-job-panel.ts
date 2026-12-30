// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue, QueueProgress } from '../logic/delete-queue.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { FolderState } from './delete-job-phase.ts'
import type { DeletePhase, StripFacts } from './delete-job-text.ts'

import { PICTURE_STATE } from '../logic/delete-queue.ts'
import { MOVED_RESULTS, serverFailure, SIBLING_SKIPPED } from '../logic/trash-report.ts'
import { formatNumber, t } from '../shared/l10n.ts'
import { folderState } from './delete-job-phase.ts'
import { countText, folderCause, folderName, heldBackNote, movedSizeText, panelTitle, partialNote, runningNote, stayedNote, stillWorkingText, withDeleted } from './delete-job-text.ts'
import { stayReason } from './trash-text.ts'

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
export function deletePanel(phase: DeletePhase | null, progress: QueueProgress, ended: boolean, timeLeft: string, facts: Pick<StripFacts, 'folder' | 'mixed' | 'stalled'>, problems: readonly string[], stayed: readonly string[]): DeletePanel {
	return {
		title: panelTitle(phase ?? 'checking', progress),
		count: countText(progress.done, progress.total),
		moved: withDeleted(movedSizeText(progress.files, progress.bytes), progress),
		timeLeft: ended ? '' : timeLeft,
		note: phase === 'partial' ? partialNote(progress.failed, facts.mixed) : (ended ? '' : runningNote()),
		stayed: ended ? [stayedNote(progress.skipped - progress.heldBack), heldBackNote(progress.heldBack)].filter((note) => note !== '').join(' ') : '',
		folders: progress.folders.map((folder) => ({
			name: folderName(folder.folder),
			count: `${folder.done} of ${folder.total}`,
			done: folder.done,
			failed: folder.failed,
			total: folder.total,
			state: folderState(folder.done, folder.failed, folder.total, folder.folder === facts.folder),
			cause: folderCause(folder.reasons),
		})),
		problems: [...(facts.stalled && !ended ? [stillWorkingText()] : []), ...problems, ...stayed],
	}
}

/** The most files the panel names; the folder rows count the rest. */
const MOST_NAMED = 100

/** "IMG_2.JPG: No longer rejected", every photo or file that stayed with its reason, as far as this tab knows the names (DELETE-002.9, .16, .22). */
export function stayedLines(queue: DeleteQueue, nameOf: (fileId: PictureId) => string | null): string[] {
	const lines = queue.entries.flatMap(({ picture, state, reason, results }) => {
		// Failed without an answer per file: the start did not go through, and the folder row says why once.
		if (reason === null || (state === PICTURE_STATE.failed && results.length === 0)) {
			return []
		}
		const own = results.filter(({ result }) => !MOVED_RESULTS.has(result) && result !== SIBLING_SKIPPED)
		// A photo decided anew or gone answers so for every file: its first one names it.
		const left = state === PICTURE_STATE.skipped ? own.slice(0, 1) : own
		const named = left.length > 0 ? left.map(({ fileId, result }) => ({ fileId, why: serverFailure(result) })) : [{ fileId: picture.files[0]!.fileId, why: reason }]
		return named.map(({ fileId, why }) => ({ name: nameOf(fileId), why: stayReason(why, picture) }))
	}).filter(({ name }) => name !== null).map(({ name, why }) => `${name}: ${why}`)
	return lines.length <= MOST_NAMED ? lines : [...lines.slice(0, MOST_NAMED), t('honeycomb', 'and {count} more', { count: formatNumber(lines.length - MOST_NAMED) })]
}
