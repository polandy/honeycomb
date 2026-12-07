// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The error code of a server error nobody expected (APP-004.10). */
const INTERNAL_CODE = 'internal'

/** Whether a value is a non-null object. */
function isRecord(data: unknown): data is Record<string, unknown> {
	return typeof data === 'object' && data !== null
}

/** The reference of an `internal` answer, from an axios error or an `ApiStatusError`; `null` for anything else (APP-004.11). */
export function internalRefOf(error: unknown): string | null {
	const body = !isRecord(error) ? null : isRecord(error.response) ? error.response.data : error.body
	return isRecord(body) && body.error === INTERNAL_CODE && typeof body.ref === 'string' ? body.ref : null
}
