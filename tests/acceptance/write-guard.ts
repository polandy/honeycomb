// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { appApiPath, isRead } from '../smoke/write-guard.ts'

const VERSION_PATH = 'v1/'

/** The only writes an acceptance run may send: reversible decisions and view state, and the reads and caches the app fills while browsing. */
export const ALLOWED_WRITES: readonly string[] = [
	'PUT flags',
	'PUT flags/sidecar-etags',
	'POST flags/take-over',
	'PUT sidecars',
	'PUT view-state',
	'PUT positions',
	'PUT quality-values',
	'PUT visual-hashes',
	'PUT xmp-cache',
	'POST sidecars/lookup',
	'POST xmp-cache/lookup',
	'POST embedded-xmp/lookup',
	'POST series/lookup',
	'POST previews',
	'POST library/scan',
]

/** Whether a request changes data in the app API of `baseUrl` and is not on the allowed list; the acceptance suite aborts it and fails. */
export function isUnlistedWrite(method: string, url: string, baseUrl: string): boolean {
	const path = appApiPath(url, baseUrl)
	if (isRead(method) || path === null) {
		return false
	}
	return !path.startsWith(VERSION_PATH) || !ALLOWED_WRITES.includes(`${method.toUpperCase()} ${path.slice(VERSION_PATH.length)}`)
}
