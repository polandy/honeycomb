// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderPreview } from './preview-model.ts'
import type { TagRun } from './selection-folders-api.ts'

import { selectionOnlyCount } from './trip-move-plan.ts'

/** What a folder row says besides its photos (SELFOLDERS-006 *Folder states*). */
export type FolderState
	= | { readonly kind: 'notScanned' }
		| { readonly kind: 'waiting' }
	/** Step 2 ended for the folder at `at` (seconds); `left` photos are still in it. */
		| { readonly kind: 'resolved', readonly at: number, readonly left: number, readonly empty: boolean }

/** What the result card counts once step 2 ended for a folder (SELFOLDERS-006.1). */
export interface ResultCard {
	readonly folders: number
	readonly tagged: number
	readonly trashed: number
	readonly stayed: number
	readonly selectionOnly: number
}

const TRASHED = 'trashed'
const TAGGED = 'tagged'

/** The seconds step 2 last moved a copy out of the folder, null when it never did. */
function resolvedAt(folderId: number, run: TagRun | null): number | null {
	const times = (run?.entries ?? []).filter((entry) => entry.action === TRASHED && entry.folderId === folderId).map((entry) => entry.recordedAt)
	return times.length === 0 ? null : Math.max(...times)
}

/** The state of a folder row; `emptyIds` are the folders the server found to hold nothing. */
export function folderState(preview: FolderPreview, run: TagRun | null, emptyIds: ReadonlySet<number>): FolderState {
	if (!preview.folder.scanned) {
		return { kind: 'notScanned' }
	}
	const at = resolvedAt(preview.folder.folderId, run)
	if (at === null) {
		return { kind: 'waiting' }
	}
	const left = preview.verdicts.length
	return { kind: 'resolved', at, left, empty: left === 0 && emptyIds.has(preview.folder.folderId) }
}

/** The scanned folders step 2 moved copies out of. */
export function resolvedIds(folders: readonly FolderPreview[], run: TagRun | null): ReadonlySet<number> {
	return new Set(folders.filter((preview) => folderState(preview, run, new Set()).kind === 'resolved').map((preview) => preview.folder.folderId))
}

/** The result card's counts; null before step 2 ended for any folder. */
export function resultCard(folders: readonly FolderPreview[], run: TagRun | null): ResultCard | null {
	const resolved = resolvedIds(folders, run)
	if (resolved.size === 0) {
		return null
	}
	const entries = run?.entries ?? []
	const distinct = (action: string) => new Set(entries.filter((entry) => entry.action === action && entry.removedAt === null).map((entry) => entry.fileId)).size
	return {
		folders: resolved.size,
		tagged: distinct(TAGGED),
		trashed: distinct(TRASHED),
		stayed: folders.filter((preview) => resolved.has(preview.folder.folderId)).reduce((sum, preview) => sum + preview.verdicts.length, 0),
		selectionOnly: selectionOnlyCount(folders, run, resolved),
	}
}
