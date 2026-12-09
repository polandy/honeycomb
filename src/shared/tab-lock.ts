// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireAndLog } from './fire-and-log.ts'

/** The part of the browser's Web Locks a tab lock uses. */
export interface TabLocks {
	readonly request: (name: string, callback: () => Promise<unknown>) => Promise<unknown>
}

/** A lock shared by the tabs of the browser: resolves with its release once no other holder has it. */
export type TabLock = () => Promise<() => void>

/** The Web Lock `name`; without Web Locks (an insecure context) it is granted at once (DELETE-005.37). */
export function tabLock(name: string, locks: TabLocks | null | undefined = globalThis.navigator?.locks): TabLock {
	if (locks === undefined || locks === null) {
		return () => Promise.resolve(() => {})
	}
	return () => new Promise((granted) => {
		// The browser releases the lock when the tab closes.
		fireAndLog(locks.request(name, () => new Promise<void>((release) => granted(release))), 'Could not hold the tab lock')
	})
}
