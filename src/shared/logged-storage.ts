// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserStorage } from './browser-storage.ts'

import { logger } from './logger.ts'

/** Text by key in the browser's storage; a storage error leaves it empty. */
export interface TextStore {
	readonly read: (key: string) => string | null
	readonly write: (key: string, value: string) => void
	readonly remove: (key: string) => void
}

/** Logs a storage error through the app's logger. */
const logStorageError = (error: unknown) => logger.error('Could not use the browser storage; the move record is off', { error })

/** A store over the storage that ignores its errors (quota, storage turned off) and logs only the first (MOVE-003.14). */
export function loggedStorage(storage: BrowserStorage, log: (error: unknown) => void = logStorageError): TextStore {
	let logged = false
	/** Runs the access; an error gives `fallback`, logged the first time. */
	function guarded<T>(access: () => T, fallback: T): T {
		try {
			return access()
		} catch (error) {
			if (!logged) {
				logged = true
				log(error)
			}
			return fallback
		}
	}
	return {
		read: (key) => guarded(() => storage().getItem(key), null),
		write: (key, value) => guarded(() => storage().setItem(key, value), undefined),
		remove: (key) => guarded(() => storage().removeItem(key), undefined),
	}
}
