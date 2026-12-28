// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PairingSettings } from '../logic/pairing.ts'

import { parseFileName } from '../logic/file-name.ts'

/** Whether the pairing knows the file's extension; the server finds the sidecar of no other photo (SELFOLDERS-005.14). */
export function isPairable(path: string, pairing: PairingSettings): boolean {
	const { extension } = parseFileName(path)
	return [...pairing.rawExtensions, ...pairing.renderedExtensions].some((listed) => listed.trim().replace(/^\./, '').toLowerCase() === extension)
}
