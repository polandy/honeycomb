// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const API_PATH = '/apps/honeycomb/api/'
const FRONT_CONTROLLER = /^\/index\.php(?=\/)/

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

/** Whether a request changes data in the app API of `baseUrl`, which the smoke suite refuses to send. */
export function isBlockedWrite(method: string, url: string, baseUrl: string): boolean {
	return !isRead(method) && appApiPath(url, baseUrl) !== null
}
