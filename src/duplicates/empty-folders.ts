// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EmptyFolder, FolderRemoval } from '../logic/cleanup-runs.ts'

import { shallowRef } from 'vue'
import { errorCodeOf } from '../api/core.ts'
import { FOLDER_REMOVAL } from '../logic/cleanup-runs.ts'
import { logger } from '../shared/logger.ts'

/** The calls of *Remove empty folder…* after a cleanup run (DUPLICATES-006.20). */
export interface EmptyFoldersApi {
	readonly emptyFolders: (run: string) => Promise<EmptyFolder[]>
	readonly trashFolder: (run: string, folderId: number) => Promise<void>
}

/** The source folders a run left empty and their removal, one click each, never automatic (DUPLICATES-006.21). */
export function useEmptyFolders(api: EmptyFoldersApi) {
	const folders = shallowRef<readonly EmptyFolder[]>([])
	const outcome = shallowRef<{ readonly folder: EmptyFolder, readonly result: FolderRemoval } | null>(null)
	let run: string | null = null

	/** Offers no folder until the next load. */
	function clear(): void {
		run = null
		folders.value = []
		outcome.value = null
	}

	/** Reads the run's empty folders; a failed read offers none. */
	async function load(key: string | null): Promise<void> {
		clear()
		run = key
		if (key === null) {
			return
		}
		try {
			const empty = await api.emptyFolders(key)
			if (run === key) {
				folders.value = empty
			}
		} catch (error) {
			logger.warn('Reading the empty folders of a cleanup failed', { error })
		}
	}

	/** Moves the folder to the trash bin; a folder that got a file meanwhile is refused and no longer offered. */
	async function remove(folder: EmptyFolder): Promise<void> {
		if (run === null) {
			return
		}
		let result: FolderRemoval = FOLDER_REMOVAL.REMOVED
		try {
			await api.trashFolder(run, folder.folderId)
		} catch (error) {
			logger.warn('The server did not move the empty folder to the trash bin', { error })
			result = errorCodeOf(error) === FOLDER_REMOVAL.NOT_EMPTY ? FOLDER_REMOVAL.NOT_EMPTY : FOLDER_REMOVAL.FAILED
		}
		if (result !== FOLDER_REMOVAL.FAILED) {
			folders.value = folders.value.filter(({ folderId }) => folderId !== folder.folderId)
		}
		outcome.value = { folder, result }
	}

	return { folders, outcome, load, remove, clear }
}

/** The empty folders of a run. */
export type EmptyFolders = ReturnType<typeof useEmptyFolders>
