// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const SESSION_BYTES = 16
const HEX = 16
const BYTE_DIGITS = 2

/** A random id of this page, 32 hex characters; `getRandomValues` works on an insecure origin too, unlike `randomUUID` (ADR 0116). */
export function pageSession(): string {
	return [...crypto.getRandomValues(new Uint8Array(SESSION_BYTES))].map((byte) => byte.toString(HEX).padStart(BYTE_DIGITS, '0')).join('')
}
