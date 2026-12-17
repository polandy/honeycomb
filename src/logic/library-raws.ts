// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Flag } from './decision.ts'
import type { QueuedPicture } from './delete-queue.ts'
import type { FolderRow } from './folder-row.ts'
import type { RejectFile, RejectScope } from './library-rejects.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'

import { isRateable } from './folder-row.ts'
import { PERMISSION_DELETE } from './library-rejects.ts'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from './pairing.ts'
import { rawFilesOf } from './raw-removal.ts'

/** More RAWs than this, or the whole library, need the word typed before they go (DELETE-006.9). */
const TYPED_CONFIRM_ABOVE = 1000
/** The word the user types to confirm a large removal. */
const CONFIRM_WORD = 'remove'

/** One pair of `GET /api/v1/library/raws`: its RAW, its JPEG, its sidecars, whether it keeps its RAW and its flag (ADR 0115). */
export interface RawPicture {
	readonly raw: RejectFile
	readonly rendered: RejectFile
	readonly sidecars: readonly RejectFile[]
	readonly keepRaw: boolean
	readonly flag: Flag
}

/** One done folder whose RAWs are still to decide. */
export interface RawFolder {
	readonly fileId: number
	readonly path: string
	readonly shared: boolean
	readonly writable: boolean
	readonly pictures: readonly RawPicture[]
}

/** Why a folder with RAWs to decide stays out of the run. */
export const RAWS_LEFT_OUT = { shared: 'shared', readOnly: 'readOnly', unchecked: 'unchecked' } as const

/** One reason of `RAWS_LEFT_OUT`. */
export type RawsLeftOut = typeof RAWS_LEFT_OUT[keyof typeof RAWS_LEFT_OUT]

/** What *Remove RAWs…* covers: one folder, the shown level with its subfolders, or every root. */
export const RAWS_SCOPE = { folder: 'folder', level: 'level', library: 'library' } as const

const ROOT = '/'

/** What the run takes of one folder: the photos losing their RAW, their files and bytes, and the photos marked *Keep RAW*. */
export interface RawFolderSummary {
	readonly fileId: number
	readonly path: string
	readonly photos: number
	readonly files: number
	readonly bytes: number
	readonly kept: number
}

/** What the summary shows: the folders taken and their sums. */
export interface RawSummary {
	readonly photos: number
	readonly files: number
	readonly bytes: number
	readonly kept: number
	readonly folders: readonly RawFolderSummary[]
}

/** Whether a folder row is under *RAWs to decide*: done, rateable, its RAWs not kept, with a RAW to remove (FOLDERS-007.34). */
export function rawsToDecide(row: FolderRow): boolean {
	return row.done !== null && (row.done.rawsKeptAt ?? null) === null && (row.rawRemovable ?? 0) > 0 && isRateable(row)
}

/** Whether a row under *RAWs to decide* offers *RAWs…*: its files may be deleted (FOLDERS-007.35). */
export function canRemoveRaws(row: FolderRow): boolean {
	return rawsToDecide(row) && (row.permissions & PERMISSION_DELETE) !== 0
}

/** The RAWs to decide of the rows: photos, bytes and folders (DELETE-006.1). */
export function rawsInRows(rows: readonly FolderRow[]): { photos: number, bytes: number, folders: number } {
	const shown = rows.filter(rawsToDecide)
	return {
		photos: shown.reduce((sum, row) => sum + (row.rawRemovable ?? 0), 0),
		bytes: shown.reduce((sum, row) => sum + (row.rawRemovableBytes ?? 0), 0),
		folders: shown.length,
	}
}

/** Whether the picture keeps its RAW: the user's toggle in the dialog, else the listing's *Keep RAW* (DELETE-006.8). */
export function keepsRaw(picture: RawPicture, toggled: ReadonlyMap<number, boolean>): boolean {
	return toggled.get(picture.raw.fileId) ?? picture.keepRaw
}

/** The folders the run takes and the ones it leaves out, in folder order: read-only always, shared unless included, and the unchecked ones (DELETE-006.7). */
export function chooseRawFolders(folders: readonly RawFolder[], includeShared: boolean, unchecked: ReadonlySet<number>): { chosen: RawFolder[], left: { path: string, why: RawsLeftOut }[] } {
	const chosen: RawFolder[] = []
	const left: { path: string, why: RawsLeftOut }[] = []
	for (const folder of folders) {
		const why: RawsLeftOut | null = !folder.writable ? RAWS_LEFT_OUT.readOnly : folder.shared && !includeShared ? RAWS_LEFT_OUT.shared : unchecked.has(folder.fileId) ? RAWS_LEFT_OUT.unchecked : null
		if (why === null) {
			chosen.push(folder)
		} else {
			left.push({ path: folder.path, why })
		}
	}
	return { chosen, left }
}

/** The folders of a scope: the folder alone, the level and every folder below it, or every folder (DELETE-006.7). */
export function rawFoldersInScope(folders: readonly RawFolder[], scope: RejectScope, path: string | null): RawFolder[] {
	if (scope === RAWS_SCOPE.library) {
		return [...folders]
	}
	return path === null ? [] : folders.filter((folder) => folder.path === path || (scope === RAWS_SCOPE.level && folder.path.startsWith(`${path}/`)))
}

/** Each picture of the folder as the cull pairs it, so the RAW's own sidecars and the JPEG's seed are found as in the grid (DELETE-003.12). */
export function listingPictures(folder: RawFolder, pictures: readonly RawPicture[]): Picture<ListingEntry>[] {
	const entries = pictures.flatMap((picture) => [picture.raw, picture.rendered, ...picture.sidecars]).map((file) => listingEntry(folder.path, file))
	return pairPictures(entries, DEFAULT_PAIRING_SETTINGS).filter((picture) => picture.raw !== null && picture.rendered !== null)
}

/** A file of the listing as the pairing reads it; the fields the listing does not carry are empty. */
function listingEntry(folder: string, file: RejectFile): ListingEntry {
	return {
		fileId: file.fileId,
		path: `${folder === ROOT ? '' : folder}/${file.name}`,
		size: file.size,
		etag: file.etag,
		mtime: 0,
		mime: '',
		captureTime: null,
		orientation: null,
		width: null,
		height: null,
		camera: null,
		flag: null,
		keepRaw: null,
		flagUpdated: null,
		visualHash: null,
		quality: null,
		exposure: null,
		sidecarEtag: null,
	}
}

/** The picture as the run takes it: the RAW with its own sidecars, its JPEG kept and checked (DELETE-006.11). */
export function queuedRaw(picture: Picture<ListingEntry>, folder: string): QueuedPicture | null {
	const files = rawFilesOf(picture)
	if (picture.raw === null || picture.rendered === null || files.length === 0) {
		return null
	}
	return {
		id: picture.raw.fileId,
		folder,
		files: files.map(({ entry }) => ({ fileId: entry.fileId, etag: entry.etag })),
		bytes: files.reduce((sum, { entry }) => sum + entry.size, 0),
		keep: [picture.rendered.fileId],
	}
}

/** What the run takes of each folder, without the pictures that keep their RAW; a folder left with no photo is dropped (DELETE-006.8). */
export function rawSummary(folders: readonly RawFolder[], toggled: ReadonlyMap<number, boolean>): RawSummary {
	const summaries: RawFolderSummary[] = []
	for (const folder of folders) {
		const removed = folder.pictures.filter((picture) => !keepsRaw(picture, toggled))
		const queued = listingPictures(folder, removed).map((picture) => queuedRaw(picture, folder.path)).filter((each) => each !== null)
		if (queued.length > 0) {
			summaries.push({
				fileId: folder.fileId,
				path: folder.path,
				photos: queued.length,
				files: queued.reduce((sum, each) => sum + each.files.length, 0),
				bytes: queued.reduce((sum, each) => sum + each.bytes, 0),
				kept: folder.pictures.length - removed.length,
			})
		}
	}
	const total = (of: (each: RawFolderSummary) => number) => summaries.reduce((sum, each) => sum + of(each), 0)
	return { photos: total((each) => each.photos), files: total((each) => each.files), bytes: total((each) => each.bytes), kept: total((each) => each.kept), folders: summaries }
}

/** Whether the summary asks for the typed word (DELETE-006.9). */
export function needsTypedRemove(scope: RejectScope, photos: number): boolean {
	return scope === RAWS_SCOPE.library || photos > TYPED_CONFIRM_ABOVE
}

/** Whether the typed text is the confirmation word, in any case: a phone keyboard capitalises it (DELETE-006.9). */
export function confirmsRemove(text: string): boolean {
	return text.trim().toLowerCase() === CONFIRM_WORD
}
