// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The Nextcloud permission bit for UPDATE; a folder without it is read-only (ADR 0040). */
export const PERMISSION_UPDATE = 2

/** Who marked a folder done, when (Unix seconds) and how many photos it held then (ADR 0049). */
export interface FolderDone {
	readonly by: string | null
	readonly at: number
	readonly photos: number
	/** When the user kept every RAW of the folder, `null` or absent while its RAWs are still to decide (ADR 0114). */
	readonly rawsKeptAt?: number | null
}

/** A picture that stands for a folder: its rendered file and that file's modification time (FOLDERS-005.18). */
export interface FolderPreview {
	readonly fileId: number
	readonly mtime: number
	/** The sidecars whose cache rows may hold its edit (FOLDERS-005.35). */
	readonly sidecarIds: readonly number[]
}

/** A preview with what its folder's cover reads its edit by. */
export interface CoverPicture extends FolderPreview {
	/** The folder it lies in, below the user's root. */
	readonly folder: string
	/** When its folder was last summarised: a new value reads the edit again. */
	readonly version: number
}

/** How many of a folder's pictures were shot on one `YYYY-MM-DD` day (ADR 0062). */
export interface ShotDay {
	readonly day: string
	readonly photos: number
}

/** One folder as `GET /api/v1/library/folders` answers; times are Unix seconds, null when unknown. */
export interface FolderRow {
	readonly fileId: number
	readonly root: string
	readonly path: string
	readonly photos: number
	readonly bytes: number
	readonly rawBytes: number
	/** The RAWs *Remove RAWs* may take of a done, rateable folder, and their bytes; absent from an older server (FOLDERS-005.29). */
	readonly rawRemovable?: number
	readonly rawRemovableBytes?: number
	readonly picked: number
	readonly rejected: number
	/** The undecided photos: `unflagged`, of a done folder at most its *n new* (FOLDERS-006.19). */
	readonly undecided: number
	/** The unflagged photos outside a done series, the undecided ones once the folder is not done. */
	readonly unflagged: number
	readonly bursts: number
	readonly oldest: number | null
	readonly newest: number | null
	readonly lastActivity: number | null
	readonly previews: readonly FolderPreview[]
	/** When the folder was summarised, Unix seconds. */
	readonly scannedAt?: number
	readonly shotDays: readonly ShotDay[]
	readonly permissions: number
	readonly done: FolderDone | null
}

/** Whether the user may mark the folder done and flag in it. */
export function isRateable(row: FolderRow): boolean {
	return (row.permissions & PERMISSION_UPDATE) !== 0
}

/** Whether the folder has photos and none is undecided. */
export function isComplete(row: FolderRow): boolean {
	return row.photos > 0 && row.undecided === 0
}

/** The undecided photos: the unflagged ones, of a done folder at most its *n new* (FOLDERS-006.19). */
export function undecidedOf(row: Pick<FolderRow, 'photos' | 'unflagged' | 'done'>): number {
	return Math.min(row.unflagged, row.done === null ? row.unflagged : newCount(row))
}

/** Photos that arrived in a done folder since *Mark done*; 0 for a folder that is not done. */
export function newCount(row: Pick<FolderRow, 'photos' | 'done'>): number {
	return row.done === null ? 0 : Math.max(0, row.photos - row.done.photos)
}

/** The file id of the folder the main button belongs to: the one visited last, else the first to act on; null when none has an action (FOLDERS-007.24). */
export function leadFolder(rows: readonly FolderRow[]): number | null {
	const actionable = rows.filter((row) => isRateable(row) && (row.done === null ? row.photos > 0 : newCount(row) > 0))
	const visited = (row: FolderRow) => row.lastActivity ?? -1
	return actionable.reduce<FolderRow | null>((lead, row) => (lead === null || visited(row) > visited(lead) ? row : lead), null)?.fileId ?? null
}

/** `part` of `whole` in whole percent; 0 when there is no whole. */
export function percent(part: number, whole: number): number {
	return whole > 0 ? Math.round(100 * part / whole) : 0
}

/** The folder's own name, the last segment of its path. */
export function folderName(row: FolderRow): string {
	return row.path.split('/').pop()!
}

/** The folder's previews as its cover shows them. */
export function coverPictures(row: Pick<FolderRow, 'path' | 'previews' | 'scannedAt'>): CoverPicture[] {
	return row.previews.map((preview) => ({ ...preview, folder: row.path, version: row.scannedAt ?? 0 }))
}
