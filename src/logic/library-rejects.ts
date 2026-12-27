// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { QueuedPicture } from './delete-queue.ts'
import type { FolderRow } from './folder-row.ts'

/** The Nextcloud permission bit for DELETE; a folder without it keeps its files (DELETE-005.2). */
export const PERMISSION_DELETE = 8

/** More photos than this, or the whole library, need the word typed before they move (DELETE-005.10). */
const TYPED_CONFIRM_ABOVE = 1000
/** The word the user types to confirm a large delete. */
const CONFIRM_WORD = 'delete'
const RESTORED = 'restored'

/** One file of the rejects listing. */
export interface RejectFile {
	readonly fileId: number
	readonly name: string
	readonly size: number
	readonly etag: string
}

/** One rejected picture: its members and the sidecars that go with them. */
export interface RejectPicture {
	readonly members: readonly RejectFile[]
	readonly sidecars: readonly RejectFile[]
	/** Whether a member is marked *Keep RAW*, which a rescue keeps. */
	readonly keepRaw: boolean
}

/** One folder of `GET /api/v1/library/rejects` (ADR 0090). */
export interface RejectFolder {
	readonly fileId: number
	readonly path: string
	readonly done: boolean
	readonly shared: boolean
	readonly writable: boolean
	readonly pictures: readonly RejectPicture[]
}

/** What the delete covers: one folder, the shown level with its subfolders, or every root. */
export type RejectScope = 'folder' | 'level' | 'library'

/** Why a folder with rejects stays out of the delete. */
export type LeftOutReason = 'shared' | 'readOnly' | 'notDone'

/** A folder left out, for *Not touched*. */
export interface LeftOutFolder {
	readonly path: string
	readonly why: LeftOutReason
	readonly photos: number
}

/** The switches of the scope step. */
export interface ScopeFilters {
	readonly includeShared: boolean
	readonly onlyDone: boolean
}

/** What the summary step shows. */
export interface RejectSummary {
	readonly photos: number
	readonly files: number
	readonly bytes: number
	readonly pairs: number
	readonly singles: number
	readonly sidecars: number
	readonly folders: readonly { readonly path: string, readonly photos: number }[]
}

/** The rejects of the library rows, the size estimated per folder from its bytes per photo (DELETE-005.1). */
export function rejectsInRows(rows: readonly FolderRow[]): { photos: number, bytes: number, folders: number } {
	let photos = 0
	let bytes = 0
	let folders = 0
	for (const row of rows) {
		if (row.rejected > 0 && row.photos > 0) {
			photos += row.rejected
			bytes += Math.round(row.rejected * row.bytes / row.photos)
			folders++
		}
	}
	return { photos, bytes, folders }
}

/** Whether a folder row's menu offers *Delete N rejected…* (DELETE-005.2). */
export function canDeleteRejects(row: FolderRow): boolean {
	return row.rejected > 0 && (row.permissions & PERMISSION_DELETE) !== 0
}

/** The folders the delete takes, and the ones it leaves out in folder order: read-only always, shared unless asked, not done with *Only folders marked done* (DELETE-005.7). */
export function chooseFolders(folders: readonly RejectFolder[], filters: ScopeFilters): { chosen: RejectFolder[], left: LeftOutFolder[] } {
	const chosen: RejectFolder[] = []
	const left: LeftOutFolder[] = []
	for (const folder of folders) {
		const why = leftOutReason(folder, filters)
		if (why === null) {
			chosen.push(folder)
		} else {
			left.push({ path: folder.path, why, photos: folder.pictures.length })
		}
	}
	return { chosen, left }
}

/** Why a folder is left out of the move, null when it is chosen. */
function leftOutReason(folder: RejectFolder, filters: ScopeFilters): LeftOutReason | null {
	if (!folder.writable) {
		return 'readOnly'
	}
	if (folder.shared && !filters.includeShared) {
		return 'shared'
	}
	return filters.onlyDone && !folder.done ? 'notDone' : null
}

/** The key a picture is rescued by: its first member's file id. */
export function pictureKey(picture: RejectPicture): number {
	return picture.members[0]?.fileId ?? 0
}

/** What moves, without the rescued pictures; a folder whose every picture is rescued is dropped (DELETE-005.9). */
export function rejectSummary(folders: readonly RejectFolder[], rescued: ReadonlySet<number>): RejectSummary {
	let files = 0
	let bytes = 0
	let pairs = 0
	let sidecars = 0
	const kept: { path: string, photos: number }[] = []
	for (const folder of folders) {
		const pictures = folder.pictures.filter((picture) => !rescued.has(pictureKey(picture)))
		for (const picture of pictures) {
			const all = [...picture.members, ...picture.sidecars]
			files += all.length
			bytes += all.reduce((sum, file) => sum + file.size, 0)
			pairs += picture.members.length > 1 ? 1 : 0
			sidecars += picture.sidecars.length
		}
		if (pictures.length > 0) {
			kept.push({ path: folder.path, photos: pictures.length })
		}
	}
	const photos = kept.reduce((sum, folder) => sum + folder.photos, 0)
	return { photos, files, bytes, pairs, singles: photos - pairs, sidecars, folders: kept }
}

/** The size the summary shows: the card line's, where it names the same photos, so both read one figure (DELETE-005.9). */
export function shownBytes(summary: { photos: number, bytes: number }, estimate?: { photos: number, bytes: number }): number {
	return estimate !== undefined && estimate.photos === summary.photos ? estimate.bytes : summary.bytes
}

/** Whether the summary asks for the typed word (DELETE-005.10). */
export function needsTypedConfirm(scope: RejectScope, photos: number): boolean {
	return scope === 'library' || photos > TYPED_CONFIRM_ABOVE
}

/** Whether the typed text is the confirmation word, in any case: a phone keyboard capitalises it (DELETE-005.10). */
export function confirmsTyped(text: string): boolean {
	return text.trim().toLowerCase() === CONFIRM_WORD
}

/** The pictures of the delete as the delete queue takes them: each not rescued, members then sidecars, with its folder and size (DELETE-005.11). */
export function queuedPictures(folders: readonly RejectFolder[], rescued: ReadonlySet<number>): QueuedPicture[] {
	return folders.flatMap((folder) => folder.pictures
		.filter((picture) => !rescued.has(pictureKey(picture)))
		.map((picture) => {
			const files = [...picture.members, ...picture.sidecars]
			return { id: pictureKey(picture), folder: folder.path, files: files.map(({ fileId, etag }) => ({ fileId, etag })), bytes: files.reduce((sum, { size }) => sum + size, 0) }
		}))
}

/** The folders of a scope: the folder alone, the level and every folder below it, or every folder (DELETE-005.7). */
export function foldersInScope(folders: readonly RejectFolder[], scope: RejectScope, path: string | null): RejectFolder[] {
	if (scope === 'library') {
		return [...folders]
	}
	if (path === null) {
		return []
	}
	return folders.filter((folder) => folder.path === path || (scope === 'level' && folder.path.startsWith(`${path}/`)))
}

/** How many pictures of a restore came back whole (DELETE-005.19). */
export function restoredCount(response: readonly (readonly { readonly fileId: number, readonly result: string }[])[]): number {
	return response.filter((picture) => picture.every((file) => file.result === RESTORED)).length
}
