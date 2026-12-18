// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClassCounts, CopyClass, CopyVerdict } from './copy-class.ts'
import type { FolderChanges, LatestScan, ScannedFolder } from './selection-folders-api.ts'

import { classTotals, folderVerdicts, stepCounts } from './copy-class.ts'
import { tripFolderText, tripName, tripTag } from './trip-tag.ts'

/** What the preview shows of one selection folder (SELFOLDERS-003). */
export interface FolderPreview {
	readonly folder: ScannedFolder
	readonly verdicts: readonly CopyVerdict[]
	readonly counts: ClassCounts
	/** The trip: the user's own or taken from the folder name. */
	readonly trip: string
	readonly tag: string
	readonly tripFolder: string | null
}

/** The preview of a scan: its folders and the totals over the ticked ones. */
export interface Preview {
	readonly folders: readonly FolderPreview[]
	readonly totals: ClassCounts
	readonly photos: number
	readonly includedFolders: number
	readonly steps: { readonly tag: number, readonly trash: number }
}

/** A chip of the folder detail: one class, or all. */
export type ClassChip = CopyClass | 'all'

/** The folder previews and the totals over the ticked folders (SELFOLDERS-003.1 to 003.3). */
export function previewOf(latest: LatestScan): Preview {
	const folders = latest.folders.map((folder): FolderPreview => {
		const verdicts = folderVerdicts(latest.copies.filter((copy) => copy.folderId === folder.folderId))
		const trip = folder.trip ?? tripName(folder.name)
		const originals = verdicts.flatMap((verdict) => (verdict.original === null ? [] : [verdict.original.path]))
		return { folder, verdicts, counts: classTotals(verdicts), trip, tag: tripTag(trip, folder.kind), tripFolder: tripFolderText(originals) }
	})
	const included = folders.filter((preview) => preview.folder.included)
	const verdicts = included.flatMap((preview) => preview.verdicts)
	return { folders, totals: classTotals(verdicts), photos: verdicts.length, includedFolders: included.length, steps: stepCounts(verdicts) }
}

/** The verdicts a chip shows (SELFOLDERS-003.4). */
export function chipVerdicts(verdicts: readonly CopyVerdict[], chip: ClassChip): readonly CopyVerdict[] {
	return chip === 'all' ? verdicts : verdicts.filter((verdict) => verdict.copyClass === chip)
}

/** The latest scan with one copy's flags changed, as the server keeps them (F0). */
export function withPairFlags(latest: LatestScan, copyId: number, flags: { excluded?: boolean, notACopy?: boolean }): LatestScan {
	return { ...latest, copies: latest.copies.map((copy) => (copy.fileId === copyId ? { ...copy, ...flags } : copy)) }
}

/** The latest scan with one folder's tick, trip or kind changed. */
export function withFolder(latest: LatestScan, folderId: number, changes: FolderChanges): LatestScan {
	return { ...latest, folders: latest.folders.map((folder) => (folder.folderId === folderId ? { ...folder, ...changes } : folder)) }
}
