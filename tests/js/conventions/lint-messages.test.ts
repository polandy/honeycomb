// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Linter } from 'eslint'

import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs module without types
import { checkMessageForm } from '../../../scripts/eslint-rules/message-form.mjs'

const GOOD = 'Do not read the clock. Use an injected clock instead (docs/dev/lint-rules.md#wall-clock).'
const DOC = join(mkdtempSync(join(tmpdir(), 'lint-doc-')), 'lint-rules.md')
writeFileSync(DOC, '# Lint rules\n\n## wall-clock\n\ntext\n\n### not-a-section\n')

const syntax = (message: string): Linter.Config[] => [{ rules: { 'no-restricted-syntax': ['error', { selector: 'Identifier', message }] } }]
const check = (config: Linter.Config[], custom: string[] = []): unknown => checkMessageForm(config, custom, DOC)

describe('checkMessageForm', () => {
	it('returns a config whose messages state the fix and a known anchor', () => {
		const config = syntax(GOOD)

		expect(check(config)).toBe(config)
	})

	it('reads the messages of no-restricted-properties, -imports patterns and vue/no-restricted-syntax', () => {
		const bad = 'Do not do this (docs/dev/lint-rules.md#wall-clock).'
		const configs: Linter.Config[][] = [
			[{ rules: { 'no-restricted-properties': ['error', { property: 'x', message: bad }] } }],
			[{ rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['x'], message: bad }] }] } }],
			[{ rules: { 'vue/no-restricted-syntax': ['error', { selector: 'Identifier', message: bad }] } }],
		]

		for (const config of configs) {
			expect(() => check(config)).toThrow(`no use-instead part: ${bad}`)
		}
	})

	it('names a message without a use-instead part', () => {
		const message = 'Inject a clock (docs/dev/lint-rules.md#wall-clock).'

		expect(() => check(syntax(message))).toThrow(`no use-instead part: ${message}`)
	})

	it('names a message that says instead before use', () => {
		const message = 'Instead of this, use a clock (docs/dev/lint-rules.md#wall-clock).'

		expect(() => check(syntax(message))).toThrow(`no use-instead part: ${message}`)
	})

	it('names a message without an anchor', () => {
		const message = 'Do not read the clock. Use an injected clock instead.'

		expect(() => check(syntax(message))).toThrow(`no docs/dev/lint-rules.md#anchor of a section: ${message}`)
	})

	it('names a message whose anchor is no section of the doc', () => {
		const message = 'Do not read the clock. Use an injected clock instead (docs/dev/lint-rules.md#unknown).'

		expect(() => check(syntax(message))).toThrow(`no docs/dev/lint-rules.md#anchor of a section: ${message}`)
	})

	it('names a message whose anchor is a deeper heading, not a section', () => {
		const message = 'Do not read the clock. Use an injected clock instead (docs/dev/lint-rules.md#not-a-section).'

		expect(() => check(syntax(message))).toThrow(`no docs/dev/lint-rules.md#anchor of a section: ${message}`)
	})

	it('checks the messages of the in-repo rules too', () => {
		expect(() => check(syntax(GOOD), ['Raw text is bad.'])).toThrow('no use-instead part: Raw text is bad.')
	})

	it('passes a config without custom messages', () => {
		expect(check([{ rules: { 'no-restricted-syntax': ['error', 'Identifier'] } }])).toBeDefined()
	})
})
