// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A source folder of a cleanup run with the copies it lost. */
export interface CleanupRunFolder {
	readonly folderId: number
	readonly path: string
	readonly copies: number
}

/** One run of *Recent cleanups*, counted in copies (DUPLICATES-006, ADR 0122). */
export interface CleanupRun {
	readonly run: string
	/** When its last file went, in seconds. */
	readonly at: number
	readonly copies: number
	readonly files: number
	readonly bytes: number
	readonly folders: readonly CleanupRunFolder[]
	/** The copies still in the trash bin. */
	readonly left: number
	readonly restored: number
	readonly gone: number
}

/** What a run's *Restore* did, in copies (DUPLICATES-006.19). */
export interface RunRestore {
	readonly restored: number
	readonly gone: number
	readonly failed: number
}

/** A source folder of a run that holds nothing now (DUPLICATES-006.20). */
export interface EmptyFolder {
	readonly folderId: number
	readonly path: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

/** Whether a value is a folder of the run with its copies. */
function isRunFolder(value: unknown): value is CleanupRunFolder {
	return isEmptyFolder(value) && isCount(value.copies)
}

/** Whether a value is one run as `GET /duplicates/cleanups` sends it. */
export function isCleanupRun(value: unknown): value is CleanupRun {
	return isRecord(value) && typeof value.run === 'string' && value.run !== '' && isCount(value.at) && isCount(value.copies) && isCount(value.files) && isCount(value.bytes)
		&& Array.isArray(value.folders) && value.folders.every(isRunFolder) && isCount(value.left) && isCount(value.restored) && isCount(value.gone)
}

/** Whether a value is the answer of a run's restore. */
export function isRunRestore(value: unknown): value is RunRestore {
	return isRecord(value) && isCount(value.restored) && isCount(value.gone) && isCount(value.failed)
}

/** Whether a value is an empty folder of a run. */
export function isEmptyFolder(value: unknown): value is EmptyFolder & Record<string, unknown> {
	return isRecord(value) && isCount(value.folderId) && typeof value.path === 'string'
}

/** The last segment of a folder path, its name. */
export function folderName(path: string): string {
	return path.split('/').filter((segment) => segment !== '').at(-1) ?? path
}

/** How a folder removal ended: moved, refused for a file that arrived, or failed. */
export const FOLDER_REMOVAL = { REMOVED: 'removed', NOT_EMPTY: 'notEmpty', FAILED: 'failed' } as const

/** One end of a folder removal. */
export type FolderRemoval = typeof FOLDER_REMOVAL[keyof typeof FOLDER_REMOVAL]
