// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RestoreResponseFile } from '../api/rejects.ts'
import type { DeleteQueue, QueuedPicture, RestoreRequest } from '../logic/delete-queue.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { SendProgress } from '../logic/request-chunks.ts'

import { ref, shallowRef } from 'vue'
import { restorable, restorePicture } from '../logic/delete-queue.ts'
import { restoredCount } from '../logic/library-rejects.ts'
import { CHUNK_LIMITS, sendInChunks } from '../logic/request-chunks.ts'
import { logger } from '../shared/logger.ts'
import { restoreFailedText } from './delete-job-text.ts'
import { restoreReason } from './rejects-text.ts'

const RESTORED = 'restored'

/** What a restore did: the files that came back, their photos' folders, and the count of photos, null without an answer. */
export interface RestoreEnd {
	readonly fileIds: ReadonlySet<PictureId>
	readonly folders: ReadonlySet<string>
	readonly count: number | null
}

/** *Restore N*: brings back every photo the run moved as it was: rejected, with the flag it was chosen with, or a RAW with its JPEG's flag (DELETE-005.19, DELETE-006.13). */
export function useDeleteRestore(send: (request: readonly RestoreRequest[]) => Promise<RestoreResponseFile[][]>, nameOf: (fileId: PictureId) => string) {
	const restoring = shallowRef<SendProgress | null>(null)
	const restored = ref<number | null>(null)
	/** What the last restore could not bring back; it stays beside a new run's own notes. */
	const problems = shallowRef<string[]>([])
	/** Counts the restores shown; one the strip left for a new run shows nothing more. */
	let shown = 0

	/** Restores the moved photos of the queue in chunks. */
	async function restore(queue: DeleteQueue): Promise<RestoreEnd> {
		const pictures = restorable(queue)
		const request = pictures.map(({ files }) => files.map(({ fileId }) => fileId))
		const pictureOf = new Map<readonly number[], QueuedPicture>(pictures.map((picture, index) => [request[index]!, picture]))
		const turn = ++shown
		problems.value = []
		restoring.value = { done: 0, total: request.length }
		const sent = await sendInChunks(request, (chunk) => send(chunk.map((files) => restorePicture(files, pictureOf.get(files)!))), (step) => {
			if (turn === shown) {
				restoring.value = { done: step, total: request.length }
			}
		}, CHUNK_LIMITS)
		if (turn === shown) {
			restoring.value = null
		}
		const files = sent.answers.flat()
		const fileIds = new Set(files.filter(({ result }) => result === RESTORED).map(({ fileId }) => fileId))
		const folders = new Set(pictures.filter((picture) => picture.files.some(({ fileId }) => fileIds.has(fileId))).map(({ folder }) => folder))
		if (sent.failure !== null) {
			logger.error('The restore from the trash bin failed', { error: sent.failure.error })
			problems.value = [restoreFailedText()]
			return { fileIds, folders, count: null }
		}
		const count = restoredCount(sent.answers)
		if (turn === shown) {
			restored.value = count
		}
		problems.value = files.filter(({ result }) => result !== RESTORED).map(({ fileId, result }) => `${nameOf(fileId)}: ${restoreReason(result)}`)
		return { fileIds, folders, count }
	}

	/** Leaves the restore shown, for a new run or an empty strip; one on its way goes on. */
	function leave() {
		shown += 1
		restoring.value = null
		restored.value = null
		problems.value = []
	}

	return { restoring, restored, problems, restore, leave }
}
