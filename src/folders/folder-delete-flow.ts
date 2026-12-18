// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderAnswer } from '../api/folder-trash.ts'
import type { ToastAction } from '../shared/toast.ts'
import type { FolderContentsCount, FolderTrashOutcome } from './folder-delete.ts'

import { ref } from 'vue'
import { RESTORE_RESULT, TRASH_RESULT } from '../api/folder-trash-wire.ts'
import { folderContentsCount, folderIdAt, restoreFolder, trashFolder } from '../api/folder-trash.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { openTrashBinText, restoreLabelText } from './folder-delete-text.ts'
import { confirmButton, outcomeOf, outcomeText, restoreCodeOf, restoreText } from './folder-delete.ts'

/** The server calls of *Delete folder…* (ADR 0118). */
export interface FolderDeleteApi {
	readonly count: (folderId: number) => Promise<FolderContentsCount>
	readonly trash: (folderId: number) => Promise<FolderAnswer>
	readonly restore: (folderId: number) => Promise<FolderAnswer>
	/** The id of a level without a row, found among its parent's children. */
	readonly childId: (path: string) => Promise<number | null>
}

/** What the flow takes from the app shell. */
export interface FolderDeleteContext {
	readonly toast: {
		readonly show: (text: string, action?: ToastAction | null, offer?: ToastAction) => unknown
		readonly showError: (text: string, action?: ToastAction | null, details?: readonly string[]) => unknown
	}
	/** Reads the folder list again. */
	readonly refresh: () => Promise<void>
	readonly openTrashBin: () => void
}

/** The folder a menu asks to delete; `fileId` null for a level without a row. */
export interface FolderDeleteTarget {
	readonly fileId: number | null
	readonly path: string
	readonly name: string
}

/** The open confirm: its folder, the counts once read, whether the count failed, the shares tick and a running request. */
export interface FolderDeleteAsking {
	readonly target: FolderDeleteTarget
	readonly fileId: number | null
	readonly counts: FolderContentsCount | null
	readonly failed: boolean
	readonly ticked: boolean
	readonly sending: boolean
}

/** The outcomes after which the list is read again: the folder or part of it left. */
const REREAD_AFTER = new Set<FolderTrashOutcome>([TRASH_RESULT.TRASHED, TRASH_RESULT.PARTIAL, TRASH_RESULT.NOT_FOUND])

/** The folder routes of the server. */
export const SERVER_FOLDER_DELETE_API: FolderDeleteApi = { count: folderContentsCount, trash: trashFolder, restore: restoreFolder, childId: folderIdAt }

/** *Delete folder…*: the confirm with the folder's counts, the trash request and its toast with *Restore* (DELETE-007). */
export function useFolderDelete(api: FolderDeleteApi, context: FolderDeleteContext) {
	const asking = ref<FolderDeleteAsking | null>(null)
	/** The path of the folder trashed last, so a level that showed it shows its parent. */
	const trashed = ref<string | null>(null)
	const trashBinAction = (): ToastAction => ({ label: openTrashBinText(), run: context.openTrashBin })
	const refresh = () => fireAndLog(context.refresh(), 'Could not read the folders again after Delete folder')

	/** Reads the counts of the open confirm, finding its id first for a level without a row. */
	async function countAgain(): Promise<void> {
		const open = asking.value
		if (open === null) {
			return
		}
		asking.value = { ...open, failed: false }
		try {
			const fileId = open.fileId ?? await api.childId(open.target.path)
			if (fileId === null) {
				throw new Error(`No folder id for ${open.target.path}`)
			}
			const counts = await api.count(fileId)
			if (asking.value?.target === open.target) {
				asking.value = { ...asking.value, fileId, counts }
			}
		} catch (error: unknown) {
			logger.error('Could not count what is in the folder', { error })
			if (asking.value?.target === open.target) {
				asking.value = { ...asking.value, failed: true }
			}
		}
	}

	/** Opens the confirm of the folder and counts what is in it. */
	async function ask(target: FolderDeleteTarget): Promise<void> {
		asking.value = { target, fileId: target.fileId, counts: null, failed: false, ticked: false, sending: false }
		await countAgain()
	}

	/** Sets the tick that ends the shares. */
	function tick(on: boolean): void {
		if (asking.value !== null) {
			asking.value = { ...asking.value, ticked: on }
		}
	}

	/** Brings the trashed folder back and reads the list again (DELETE-007.5). */
	async function restore(name: string, fileId: number): Promise<void> {
		let code: string = RESTORE_RESULT.FAILED
		try {
			const answer = await api.restore(fileId)
			code = restoreCodeOf(answer.status, answer.body)
		} catch (error: unknown) {
			logger.error('Could not restore the folder', { error })
		}
		if (code === RESTORE_RESULT.RESTORED) {
			trashed.value = null
			context.toast.show(restoreText(code, name))
		} else {
			context.toast.showError(restoreText(code, name), trashBinAction())
		}
		refresh()
	}

	/** Sends the delete once the counts are read and any needed tick is set, then says how it ended (DELETE-007.4, .6, .7). */
	async function confirm(): Promise<void> {
		const open = asking.value
		if (open === null || open.fileId === null || open.sending || confirmButton(open.counts, open.ticked).reason !== null) {
			return
		}
		const { fileId, target } = open
		asking.value = { ...open, sending: true }
		let answer: ReturnType<typeof outcomeOf> = { outcome: TRASH_RESULT.FAILED, stayed: [] }
		try {
			const reply = await api.trash(fileId)
			answer = outcomeOf(reply.status, reply.body)
		} catch (error: unknown) {
			logger.error('Could not move the folder to the trash bin', { error })
		}
		asking.value = null
		const text = outcomeText(answer.outcome, target.name, answer.stayed.length)
		if (answer.outcome === TRASH_RESULT.TRASHED) {
			trashed.value = target.path
			context.toast.show(text, { label: restoreLabelText(), run: () => fireAndLog(restore(target.name, fileId), 'Could not restore the folder') }, trashBinAction())
		} else if (answer.outcome === TRASH_RESULT.PARTIAL) {
			context.toast.showError(text, trashBinAction(), answer.stayed)
		} else {
			context.toast.showError(text)
		}
		if (REREAD_AFTER.has(answer.outcome)) {
			refresh()
		}
	}

	/** Closes the confirm without a request. */
	function cancel(): void {
		asking.value = null
	}

	return { asking, trashed, ask, countAgain, tick, confirm, cancel, restore }
}

/** The flow as the *Folders* screen holds it. */
export type FolderDeleteFlow = ReturnType<typeof useFolderDelete>
