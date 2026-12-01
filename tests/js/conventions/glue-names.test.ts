// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync } from 'node:fs'
import { basename } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = new URL('../../../src/', import.meta.url)
// logic/ is the pure side; api/ holds the endpoint clients, named after their endpoint (ADR 0059).
const NOT_GLUE = new Set(['logic', 'api', 'components'])
const names = (folder: string) => readdirSync(new URL(folder, SRC), { recursive: true, encoding: 'utf8' }).map((file) => basename(file).replace(/\.ts$/, ''))
const logic = new Set(names('logic/'))
const glueFolders = readdirSync(SRC, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !NOT_GLUE.has(entry.name)).map((entry) => entry.name)

describe('the glue files in src/', () => {
	it('finds the logic modules and the domain folders it checks', () => {
		expect(logic).toContain('cull')
		expect(glueFolders).toContain('cull')
		expect(glueFolders).not.toContain('logic')
	})

	it.each(glueFolders)('in %s share no name with a src/logic module (conventions §1)', (folder) => {
		expect(names(`${folder}/`).filter((name) => logic.has(name))).toEqual([])
	})
})
