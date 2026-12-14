// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const API_PATH = '/apps/honeycomb/api/'
const FRONT_CONTROLLER = /^\/index\.php(?=\/)/
const VERSION_PATH = 'v1/'

/** The writes the app sends on its own while it lists and shows photos: lookups, caches, the library index and the flag rows of pictures seen for the first time. */
export const BOOKKEEPING_WRITES: readonly string[] = [
	'PUT flags/sidecar-etags',
	'POST flags/take-over',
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

/** The POSTs below `v1/` that only read: the Immich screen sends its filter as a body (ImmichController). */
export const IMMICH_READ_POSTS: readonly RegExp[] = [/^v1\/immich\/[^/]+\/(?:assets|counts)$/]

/** Whether `method` only reads. */
export function isRead(method: string): boolean {
	return READ_METHODS.has(method.toUpperCase())
}

/** The path of `url` below the app API of `baseUrl`, without query and trailing slash, with or without `/index.php` (pretty URLs); `null` outside it. */
export function appApiPath(url: string, baseUrl: string): string | null {
	const base = baseUrl.replace(/\/+$/, '')
	if (!url.startsWith(`${base}/`)) {
		return null
	}
	const path = url.slice(base.length).split(/[?#]/)[0]!.replace(/\/{2,}/g, '/').replace(FRONT_CONTROLLER, '')
	return path.startsWith(API_PATH) ? path.slice(API_PATH.length).replace(/\/+$/, '') : null
}

/** Whether `method` and the app API `path` make one of the `listed` writes. */
export function isListed(method: string, path: string, listed: readonly string[]): boolean {
	return path.startsWith(VERSION_PATH) && listed.includes(`${method.toUpperCase()} ${path.slice(VERSION_PATH.length)}`)
}

/** Whether `method` and the app API `path` make a POST that only reads, one of `patterns`. */
export function isReadPost(method: string, path: string, patterns: readonly RegExp[]): boolean {
	return method.toUpperCase() === 'POST' && patterns.some((pattern) => pattern.test(path))
}

/** Whether a request changes data in the app API of `baseUrl` beyond the app's bookkeeping, which the smoke suite refuses to send. */
export function isBlockedWrite(method: string, url: string, baseUrl: string): boolean {
	const path = appApiPath(url, baseUrl)
	return !isRead(method) && path !== null && !isListed(method, path, BOOKKEEPING_WRITES) && !isReadPost(method, path, IMMICH_READ_POSTS)
}
