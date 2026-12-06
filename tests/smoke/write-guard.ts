// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const API_PATH = '/index.php/apps/honeycomb/api/'

/** Whether a request changes data in the app API of `baseUrl`, which the smoke suite refuses to send. */
export function isBlockedWrite(method: string, url: string, baseUrl: string): boolean {
	if (READ_METHODS.has(method.toUpperCase())) {
		return false
	}
	return url.startsWith(baseUrl.replace(/\/+$/, '') + API_PATH)
}
