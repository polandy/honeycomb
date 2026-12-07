// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Rule } from 'eslint'

import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs module without types
import { COMPARED_MESSAGE, createNoMagicString, REPEATED_MESSAGE } from '../../../scripts/eslint-rules/no-magic-string.mjs'

RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

type Source = { path: string, text: string }

const FILE = 'src/grid/example.ts'
const OTHER = 'src/cull/other.ts'
const COMPONENT = 'src/cull/OtherView.vue'

const rule = (sources: Source[]): Rule.RuleModule => createNoMagicString(() => sources)
const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } })
const compared = [{ messageId: 'compared' }]
const repeated = (file: string) => [{ messageId: 'repeated', data: { value: 'grid', file } }]

describe('no-magic-string', () => {
	it('states the fix and the constant convention in its messages', () => {
		for (const message of [COMPARED_MESSAGE, REPEATED_MESSAGE]) {
			expect(message).toMatch(/Use a named exported UPPER_SNAKE_CASE constant .+ instead \(docs\/dev\/lint-rules\.md#magic-string\)/)
		}
	})

	tester.run('compared or switched literals', rule([]), {
		valid: [
			{ name: 'an empty string', code: 'export const empty = (value: string): boolean => value === \'\'', filename: FILE },
			{ name: 'a typeof check', code: 'export const isText = (value: unknown): boolean => typeof value === \'string\'', filename: FILE },
			{ name: 'a literal used once outside a comparison', code: 'export const label = (): string => \'grid\'', filename: FILE },
			{ name: 'a comparison in a test file', code: 'export const pick = (flag: string): boolean => flag === \'pick\'', filename: 'src/grid/example.test.ts' },
			{ name: 'a comparison under tests/', code: 'export const pick = (flag: string): boolean => flag === \'pick\'', filename: 'tests/js/example.ts' },
		],
		invalid: [
			{ name: '===', code: 'export const pick = (flag: string): boolean => flag === \'pick\'', filename: FILE, errors: compared },
			{ name: '!== on the left side', code: 'export const pick = (flag: string): boolean => \'pick\' !== flag', filename: FILE, errors: compared },
			{ name: '==', code: 'export const pick = (flag: string): boolean => flag == \'pick\'', filename: FILE, errors: compared },
			{ name: 'a short literal', code: 'export const pick = (flag: string): boolean => flag != \'p\'', filename: FILE, errors: compared },
			{ name: 'a case label', code: 'export function rank(flag: string): number {\n\tswitch (flag) {\n\t\tcase \'pick\': return 1\n\t\tdefault: return 0\n\t}\n}', filename: FILE, errors: compared },
		],
	})

	tester.run('literals repeated across files', rule([
		{ path: OTHER, text: 'export const mode = (): string => \'grid\'\nexport const id = (): string => \'id\'\nexport const isText = (value: unknown): boolean => typeof value === \'string\'' },
		{ path: COMPONENT, text: '<template><div class="tile" /></template>\n<script setup lang="ts">\nconst view = \'tile-view\'\n</script>' },
		{ path: 'src/shared/view-modes.ts', text: 'export const LOUPE_MODE = \'loupe\'\nexport const LIST_MODES = [\'list\'] as const\nexport const defaultMode = \'table\'' },
		{ path: 'src/shared/ignored.ts', text: 'import { x } from \'./shared-path\'\nexport const label = t(\'honeycomb\', \'Shared text\')\nexport const keyed = { sharedKey: 1, \'quoted-key\': 2 }\nexport type Kind = \'kind-a\'' },
	]), {
		valid: [
			{ name: 'a literal shorter than three characters', code: 'export const id = (): string => \'id\'', filename: FILE },
			{ name: 'a literal of the same file only', code: 'export const a = (): string => \'only-here\'\nexport const b = (): string => \'only-here\'', filename: FILE },
			{ name: 'the file the other occurrence lives in', code: 'export const mode = (): string => \'grid\'', filename: OTHER },
			{ name: 'an i18n call', code: 'export const label = t(\'honeycomb\', \'Shared text\')\nexport const count = n(\'honeycomb\', \'Shared text\', \'grid\', 2)', filename: FILE },
			{ name: 'an import path', code: 'import { x } from \'./shared-path\'\nexport { y } from \'./shared-path\'\nexport * from \'./shared-path\'\nexport const load = () => import(\'./shared-path\')\nexport const keep = x', filename: FILE },
			{ name: 'an object key', code: 'export const keyed = { \'quoted-key\': 1, [\'quoted-key\']: 2 }\nexport const read = (map: Record<string, number>): number | undefined => map[\'quoted-key\']\nexport const has = (map: object): boolean => \'quoted-key\' in map\nexport class Keyed { \'quoted-key\' = 1 }\nexport interface Shape { \'quoted-key\': number }', filename: FILE },
			{ name: 'a CSS class name in a component template', code: 'export const label = (): string => \'tile\'', filename: FILE },
			{ name: 'an UPPER_SNAKE_CASE constant definition', code: 'const VIEW_MODE = \'grid\'\nexport const viewMode = VIEW_MODE', filename: FILE },
			{ name: 'an as const definition', code: 'const modes = [\'grid\', \'loupe\'] as const\nexport const first = modes[0]', filename: FILE },
			{ name: 'an exported constant definition', code: 'export const gridMode = \'grid\'', filename: FILE },
			{ name: 'a literal type', code: 'export type Kind = \'kind-a\' | \'grid\'', filename: FILE },
			{ name: 'a typeof check another file makes too', code: 'export const isText = (value: unknown): boolean => \'string\' !== typeof value', filename: FILE },
			{ name: 'a directive', code: '\'use strict\'\nexport const a = 1', filename: FILE },
			{ name: 'a literal another file uses only as an ignored kind', code: 'export const path = (): string[] => [\'./shared-path\', \'Shared text\', \'sharedKey\', \'quoted-key\', \'kind-a\']', filename: FILE },
		],
		invalid: [
			{ name: 'a literal another file uses', code: 'export const mode = (): string => \'grid\'', filename: FILE, errors: repeated(OTHER) },
			{ name: 'a literal in a component script', code: 'export const view = (): string => \'tile-view\'', filename: FILE, errors: [{ messageId: 'repeated', data: { value: 'tile-view', file: COMPONENT } }] },
			{ name: 'a literal another file defines as a constant', code: 'export const modes = (): string[] => [\'loupe\', \'list\', \'table\']', filename: FILE, errors: ['loupe', 'list', 'table'].map((value) => ({ messageId: 'repeated', data: { value, file: 'src/shared/view-modes.ts' } })) },
			{ name: 'a repeated literal in a local camelCase const', code: 'export function mode(): string {\n\tconst current = \'grid\'\n\treturn current\n}', filename: FILE, errors: repeated(OTHER) },
			{ name: 'a repeated and compared literal, reported once as compared', code: 'export const isGrid = (mode: string): boolean => mode === \'grid\'', filename: FILE, errors: compared },
		],
	})
})
