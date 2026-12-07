// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { appApiPath, BOOKKEEPING_WRITES, isListed, isRead } from '../smoke/write-guard.ts'

/** The only writes an acceptance run may send: reversible decisions and view state, and the app's own bookkeeping while browsing. */
export const ALLOWED_WRITES: readonly string[] = [
	'PUT flags',
	'PUT sidecars',
	'PUT view-state',
	...BOOKKEEPING_WRITES,
]

/** Whether a request changes data in the app API of `baseUrl` and is not on the allowed list; the acceptance suite aborts it and fails. */
export function isUnlistedWrite(method: string, url: string, baseUrl: string): boolean {
	const path = appApiPath(url, baseUrl)
	if (isRead(method) || path === null) {
		return false
	}
	return !isListed(method, path, ALLOWED_WRITES)
}
