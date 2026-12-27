// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderPreview } from './preview-model.ts'
import type { TagRun } from './selection-folders-api.ts'
import type { Step1Facts, TrashLines } from './trash-plan.ts'

import { TRASHED } from './tag-actions.ts'
import { everTrashed, step1Ended, trashedSinceTagged } from './tag-log.ts'
import { NO_FACTS, trashPlan } from './trash-plan.ts'
import { offeredCounts } from './trip-move-plan.ts'

/** What a folder row says besides its photos (SELFOLDERS-006 *Folder states*). */
export type FolderState
	= | { readonly kind: 'notScanned' }
		| { readonly kind: 'waiting' }
	/** Step 2 ended for the folder at `at` (seconds); `left` photos are still in it. */
		| { readonly kind: 'resolved', readonly at: number, readonly left: number, readonly empty: boolean }
	/** Step 1 ended for the folder and step 2 never had a copy to move (SELFOLDERS-006.10). */
		| { readonly kind: 'nothingToTrash', readonly left: number, readonly empty: boolean }

/** What the result card counts once step 2 ended for a folder (SELFOLDERS-006.1). */
export interface ResultCard {
	readonly folders: number
	/** The folders among them that had no copy to trash. */
	readonly nothingToTrash: number
	readonly tagged: number
	readonly trashed: number
	readonly stayed: number
	/** What stays in the folders, by why it stays. */
	readonly stays: TrashLines
	readonly selectionOnly: number
	/** The edited and DNG only copies the move offers. */
	readonly copies: number
}

/** The folder as if it were ticked: its state does not depend on the tick. */
const asTicked = (preview: FolderPreview): FolderPreview => ({ ...preview, folder: { ...preview.folder, included: true } })

/** The seconds step 2 last moved a copy out of the folder. */
const trashedAt = (folderId: number, log: TagRun | null) => Math.max(...(log?.entries ?? []).filter((entry) => entry.action === TRASHED && entry.folderId === folderId).map((entry) => entry.recordedAt))

/** Whether the folder is done with step 2: it moved copies since step 1 last wrote, or step 1 ended and leaves it none. */
function isDone(preview: FolderPreview, log: TagRun | null, facts: Step1Facts): boolean {
	return trashedSinceTagged(log, preview.folder.folderId)
		|| (step1Ended(preview, log, facts) && trashPlan([asTicked(preview)], log, facts).pairs.length === 0)
}

/** The state of a folder row; `emptyIds` are the folders the server found to hold nothing. */
export function folderState(preview: FolderPreview, log: TagRun | null, emptyIds: ReadonlySet<number>, facts: Step1Facts = NO_FACTS): FolderState {
	const { folderId, scanned } = preview.folder
	if (!scanned) {
		return { kind: 'notScanned' }
	}
	if (!isDone(preview, log, facts)) {
		return { kind: 'waiting' }
	}
	const left = preview.verdicts.length
	const empty = left === 0 && emptyIds.has(folderId)
	return everTrashed(log, folderId) ? { kind: 'resolved', at: trashedAt(folderId, log), left, empty } : { kind: 'nothingToTrash', left, empty }
}

/** The scanned folders that are done with step 2 (SELFOLDERS-006.10). */
export function resolvedIds(folders: readonly FolderPreview[], log: TagRun | null, facts: Step1Facts = NO_FACTS): ReadonlySet<number> {
	return new Set(folders.filter((preview) => preview.folder.scanned && isDone(preview, log, facts)).map((preview) => preview.folder.folderId))
}

/** The result card's counts; null before any folder is done with step 2. */
export function resultCard(folders: readonly FolderPreview[], log: TagRun | null, facts: Step1Facts = NO_FACTS): ResultCard | null {
	const resolved = resolvedIds(folders, log, facts)
	if (resolved.size === 0) {
		return null
	}
	const entries = log?.entries ?? []
	const distinct = (action: string) => new Set(entries.filter((entry) => entry.action === action && entry.removedAt === null).map((entry) => entry.fileId)).size
	const done = folders.filter((preview) => resolved.has(preview.folder.folderId))
	return {
		folders: resolved.size,
		nothingToTrash: done.filter((preview) => !everTrashed(log, preview.folder.folderId)).length,
		tagged: distinct('tagged'),
		trashed: distinct(TRASHED),
		stayed: done.reduce((sum, preview) => sum + preview.verdicts.length, 0),
		stays: trashPlan(done.map(asTicked), log, facts).lines,
		...offeredCounts(folders, log, resolved),
	}
}
