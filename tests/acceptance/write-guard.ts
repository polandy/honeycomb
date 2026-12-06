// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const API_PATH = '/index.php/apps/honeycomb/api/v1/'

/** The only writes an acceptance run may send: reversible decisions and view state, and the reads and caches the app fills while browsing. */
export const ALLOWED_WRITES: readonly string[] = [
	'PUT flags',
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
	const verb = method.toUpperCase()
	const prefix = baseUrl.replace(/\/+$/, '') + API_PATH
	if (READ_METHODS.has(verb) || !url.startsWith(prefix)) {
		return false
	}
	const endpoint = url.slice(prefix.length).split(/[?#]/)[0]!.replace(/\/+$/, '')
	return !ALLOWED_WRITES.includes(`${verb} ${endpoint}`)
}
