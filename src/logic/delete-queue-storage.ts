// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue, QueuedPicture } from './delete-queue.ts'
import type { TrashRequestFile } from './trash-report.ts'

import { createQueue, PICTURE_STATE } from './delete-queue.ts'

/** The version of the stored queue; another version is dropped (DELETE-005.38). */
export const STORED_QUEUE_VERSION = 1

const KEY_PREFIX = 'honeycomb.deleteQueue.'
const EXPECT = 'rejected'

/** Thrown when a stored queue cannot be read: not JSON, another version, or the wrong shape. */
export class StoredQueueError extends Error {}

/** The `localStorage` key of the user's stored queue (DELETE-005.34). */
export function storedQueueKey(userId: string): string {
	return KEY_PREFIX + userId
}

/** The queue as stored: the run id, the folders and each picture not yet answered with its files' ids and ETags, no names (ADR 0093). */
export function serialiseQueue(queue: DeleteQueue): string {
	const pictures = queue.entries.filter(({ state }) => state === PICTURE_STATE.queued || state === PICTURE_STATE.sent).map(({ picture }) => picture)
	const folders = [...new Set(pictures.map(({ folder }) => folder))]
	return JSON.stringify({
		version: STORED_QUEUE_VERSION,
		runId: queue.runId,
		expect: EXPECT,
		folders,
		pictures: pictures.map(({ id, folder, bytes, files }) => ({ id, folder: folders.indexOf(folder), bytes, files })),
	})
}

/** The stored queue as a fresh queue, every picture queued; throws `StoredQueueError` for one it cannot read. */
export function restoreQueue(text: string): DeleteQueue {
	let stored: unknown
	try {
		stored = JSON.parse(text)
	} catch (error) {
		throw new StoredQueueError('The stored delete queue is not JSON.', { cause: error })
	}
	if (!isRecord(stored) || stored.version !== STORED_QUEUE_VERSION || typeof stored.runId !== 'string' || stored.expect !== EXPECT) {
		throw new StoredQueueError('The stored delete queue has another version or no run id.')
	}
	const { folders, pictures } = stored
	if (!Array.isArray(folders) || !folders.every((folder) => typeof folder === 'string') || !Array.isArray(pictures)) {
		throw new StoredQueueError('The stored delete queue has no folders or pictures.')
	}
	return createQueue(stored.runId, pictures.map((picture) => storedPicture(picture, folders)))
}

/** One stored picture, its folder looked up by index. */
function storedPicture(value: unknown, folders: readonly string[]): QueuedPicture {
	if (!isRecord(value) || !isCount(value.id) || !isCount(value.bytes) || !isCount(value.folder) || value.folder >= folders.length) {
		throw new StoredQueueError('A stored picture has no id, size or folder.')
	}
	const { files } = value
	if (!Array.isArray(files) || files.length === 0 || !files.every(isStoredFile)) {
		throw new StoredQueueError('A stored picture has no valid files.')
	}
	return { id: value.id, folder: folders[value.folder]!, bytes: value.bytes, files }
}

/** Whether a stored file has an id, an ETag and, if any, `permanent: true`. */
function isStoredFile(value: unknown): value is TrashRequestFile {
	return isRecord(value) && isCount(value.fileId) && typeof value.etag === 'string' && (value.permanent === undefined || value.permanent === true)
}

/** Whether the value is a whole number of zero or more. */
function isCount(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= 0 // cast: Number.isInteger checked the type
}

/** Whether the value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
