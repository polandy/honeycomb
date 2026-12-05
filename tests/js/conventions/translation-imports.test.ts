// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const WRAPPER = join('src', 'shared', 'l10n.ts')
const NEXTCLOUD_IMPORT = /import \{([^}]*)\} from '@nextcloud\/l10n'/g

function sources(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		return entry.isDirectory() ? sources(path) : /\.(ts|vue)$/.test(entry.name) ? [path] : []
	})
}

/** The names `code` takes from `@nextcloud/l10n`. */
function importedNames(code: string): string[] {
	return [...code.matchAll(NEXTCLOUD_IMPORT)].flatMap((match) => match[1]!.split(',').map((name) => name.trim().replace(/ as .*/, '')))
}

describe('t() and n() come from shared/l10n.ts', () => {
	// They render as plain text; the library's own escape would show "20&#39;000" in de-CH.
	it('holds in src/', () => {
		const offenders = sources('src')
			.filter((file) => file !== WRAPPER)
			.filter((file) => importedNames(readFileSync(file, 'utf8')).some((name) => name === 't' || name === 'n'))
		expect(offenders).toEqual([])
	})

	it('spots the library import', () => {
		expect(importedNames("import { getFirstDay, n as plural, t } from '@nextcloud/l10n'\n")).toEqual(['getFirstDay', 'n', 't'])
	})
})
