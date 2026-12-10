// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const skill = new URL('../../../.claude/skills/verify-honeycomb/', import.meta.url)
const files = ['SKILL.md', ...readdirSync(new URL('features/', skill)).map((f) => `features/${f}`)]

/** Every fenced line and inline code span of a markdown file. */
function codeOf(md: string): string[] {
	const fenced = [...md.matchAll(/^```\w*\n([\s\S]*?)^```/gm)].flatMap((m) => (m[1] ?? '').split('\n'))
	const prose = md.replace(/^```\w*\n[\s\S]*?^```/gm, '')
	return [...fenced, ...[...prose.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? '')]
}

// What fanin's verify run refuses in a Bash call.
const refused: Array<[string, RegExp]> = [
	['VAR=value prefix', /(^|\s)[A-Za-z_][A-Za-z0-9_]*=/],
	['export', /\bexport\b/],
	['echo', /\becho\b/],
	['command substitution', /\$\(/],
	['pipe', /\|/],
	['chained command', /&&|;/],
	['grep, tail or head', /(^|\s)(grep|tail|head)(\s|$)/],
]

describe('the verify-honeycomb skill commands', () => {
	for (const file of files) {
		it(`${file} shows only calls fanin's verify run allows`, () => {
			const hits = codeOf(readFileSync(new URL(file, skill), 'utf8')).flatMap((code) => refused.filter(([, re]) => re.test(code)).map(([name]) => `${name}: ${code}`))

			expect(hits).toEqual([])
		})
	}

	it('SKILL.md calls every helper through bash on its own', () => {
		const calls = codeOf(readFileSync(new URL('SKILL.md', skill), 'utf8')).filter((c) => /\/helpers\/\w+\.sh/.test(c))

		expect(calls.length).toBeGreaterThan(0)
		for (const call of calls) {
			expect(call).toMatch(/^bash \.claude\/skills\/verify-honeycomb\/helpers\/\w+\.sh( [\w<>-]+)?$/)
		}
	})
})
