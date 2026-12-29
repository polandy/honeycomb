// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RestoreResponseFile } from '../api/rejects.ts'
import type { DeleteQueue, QueuedPicture, RestoreRequest } from '../logic/delete-queue.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SendProgress } from '../logic/request-chunks.ts'

import { ref, shallowRef } from 'vue'
import { PICTURE_STATE, restorePicture } from '../logic/delete-queue.ts'
import { restoredCount } from '../logic/library-rejects.ts'
import { CHUNK_LIMITS, sendInChunks } from '../logic/request-chunks.ts'
import { logger } from '../shared/logger.ts'
import { restoreFailedText } from './delete-job-text.ts'
import { restoreReason } from './rejects-text.ts'

const RESTORED = 'restored'

/** What a restore did: what could not come back, the files that did, and whether it was answered. */
export interface RestoreEnd {
	readonly problems: string[]
	readonly fileIds: ReadonlySet<PictureId>
	readonly answered: boolean
}

/** *Restore N*: brings back every photo the run moved as it was: rejected, with the flag it was chosen with, or a RAW with its JPEG's flag (DELETE-005.19, DELETE-006.13). */
export function useDeleteRestore(send: (request: readonly RestoreRequest[]) => Promise<RestoreResponseFile[][]>, nameOf: (fileId: PictureId) => string) {
	const restoring = shallowRef<SendProgress | null>(null)
	const restored = ref<number | null>(null)

	/** Restores the moved photos of the queue in chunks. */
	async function restore(queue: DeleteQueue): Promise<RestoreEnd> {
		const pictures = queue.entries.filter(({ state }) => state === PICTURE_STATE.moved).map(({ picture }) => picture)
		const request = pictures.map(({ files }) => files.map(({ fileId }) => fileId))
		const pictureOf = new Map<readonly number[], QueuedPicture>(pictures.map((picture, index) => [request[index]!, picture]))
		restoring.value = { done: 0, total: request.length }
		const sent = await sendInChunks(request, (chunk) => send(chunk.map((files) => restorePicture(files, pictureOf.get(files)!))), (step) => {
			restoring.value = { done: step, total: request.length }
		}, CHUNK_LIMITS)
		restoring.value = null
		const files = sent.answers.flat()
		const fileIds = new Set(files.filter(({ result }) => result === RESTORED).map(({ fileId }) => fileId))
		if (sent.failure !== null) {
			logger.error('The restore from the trash bin failed', { error: sent.failure.error })
			return { problems: [restoreFailedText()], fileIds, answered: false }
		}
		restored.value = restoredCount(sent.answers)
		return { problems: files.filter(({ result }) => result !== RESTORED).map(({ fileId, result }) => `${nameOf(fileId)}: ${restoreReason(result)}`), fileIds, answered: true }
	}

	return { restoring, restored, restore }
}
