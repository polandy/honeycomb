// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onTestFinished } from 'vitest'

/** A new empty folder that goes when the test ends. */
export function tempFolder(): string {
	const folder = mkdtempSync(join(tmpdir(), 'honeycomb-look-'))
	onTestFinished(() => rmSync(folder, { recursive: true }))
	return folder
}
