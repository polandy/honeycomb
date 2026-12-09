// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue } from '../logic/delete-queue.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'

import { restoreQueue, serialiseQueue, StoredQueueError, storedQueueKey } from '../logic/delete-queue-storage.ts'
import { readStored, removeStored } from '../shared/browser-storage.ts'
import { logger } from '../shared/logger.ts'

/** The user's delete queue in the browser's storage, kept for a resume after a reload (ADR 0093). */
export interface DeleteQueueStore {
	/** The stored queue with every picture queued, or null; an unreadable entry is removed and logged. */
	readonly load: () => DeleteQueue | null
	/** Stores the queue's unanswered pictures; false when the storage cannot be written. */
	readonly save: (queue: DeleteQueue) => boolean
	readonly remove: () => void
}

/** Logs a dropped entry through the app's logger. */
const logDropped = (message: string, error: unknown) => logger.warn(message, { error })

/** The store of `user`'s queue; without a user nothing is stored (DELETE-005.34, .38, .39). */
export function deleteQueueStore(storage: BrowserStorage, user: string | null, log: (message: string, error: unknown) => void = logDropped): DeleteQueueStore {
	if (user === null) {
		return { load: () => null, save: () => false, remove: () => {} }
	}
	const key = storedQueueKey(user)
	/** The stored queue, if it holds a picture. */
	function load(): DeleteQueue | null {
		const text = readStored(storage, key)
		if (text === null) {
			return null
		}
		try {
			const queue = restoreQueue(text)
			if (queue.entries.length > 0) {
				return queue
			}
		} catch (error) {
			if (!(error instanceof StoredQueueError)) {
				throw error
			}
			log('Dropped a stored delete queue it cannot read', error)
		}
		removeStored(storage, key)
		return null
	}
	/** Writes the queue; a full or blocked storage answers false. */
	function save(queue: DeleteQueue): boolean {
		try {
			storage().setItem(key, serialiseQueue(queue))
			return true
		} catch {
			return false
		}
	}
	return { load, save, remove: () => removeStored(storage, key) }
}
