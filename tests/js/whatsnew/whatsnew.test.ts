// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { compareVersions, isVersion, parseWhatsNew, WhatsNewError } from '../../../src/whatsnew/whatsnew.ts'

const HEADER = '# What\'s new\nlanguages: en\nsince: 0.22.0\n'
const point = (n: number) => `- **Thing ${n}.** Do it in one tap. \`Loupe > Edit\``
const section = (body: string, version = '0.22.0') => `${HEADER}\n## ${version}\n${body}\n`
const points = (count: number) => section(['### en', ...Array.from({ length: count }, (_, i) => point(i + 1))].join('\n'))
const failure = (text: string) => () => parseWhatsNew(text)

describe('parseWhatsNew', () => {
	// spec: APP-007.1
	it('reads the header of a file with no section yet', () => {
		expect(parseWhatsNew(HEADER)).toEqual({ languages: ['en'], since: '0.22.0', sections: [] })
	})

	// spec: APP-007.1
	it('reads points and a release with nothing to see, in file order', () => {
		const text = `${section(`### en\n${point(1)}`, '0.23.0')}\n## 0.22.0\nnothing visible: server clean-up only\n`
		expect(parseWhatsNew(text).sections).toEqual([
			{ version: '0.23.0', nothingVisible: null, points: { en: [{ title: 'Thing 1.', text: 'Do it in one tap.', place: 'Loupe > Edit' }] } },
			{ version: '0.22.0', nothingVisible: 'server clean-up only', points: {} },
		])
	})

	// spec: APP-007.1
	it('skips blank and comment lines', () => {
		const text = `# What's new\n\n<!-- markdownlint-disable-file MD013 -->\n\n${HEADER.slice(HEADER.indexOf('languages'))}\n## 0.22.0\n\n### en\n\n${point(1)}\n`
		expect(parseWhatsNew(text).sections[0]?.points.en).toHaveLength(1)
	})

	// spec: APP-007.1
	it('reads every language of the header, with CRLF line ends', () => {
		const text = section(`### de\n${point(1)}\n### en\n${point(2)}`).replace('languages: en', 'languages: de, en').replaceAll('\n', '\r\n')
		expect(Object.keys(parseWhatsNew(text).sections[0]?.points ?? {})).toEqual(['de', 'en'])
	})

	// spec: APP-007.2
	it.each([
		['an empty file', '', 'line 1'],
		['another title', HEADER.replace('What\'s new', 'News'), 'line 1'],
		['no languages', '# What\'s new\nsince: 0.22.0\n', 'languages'],
		['a language twice', HEADER.replace('languages: en', 'languages: en, en'), 'languages'],
		['no since', '# What\'s new\nlanguages: en\n', 'since'],
		['since that is no version', HEADER.replace('0.22.0', '0.22'), 'since'],
		['a heading that is no version', section(`### en\n${point(1)}`, 'next'), 'next'],
		['text before the first section', `${HEADER}\nhello\n`, 'hello'],
		['an empty section', section(''), '0.22.0'],
		['a language block with no point', section('### en'), '0.22.0'],
		['an unknown language', section(`### fr\n${point(1)}`), 'fr'],
		['a language block twice', section(`### en\n${point(1)}\n### en\n${point(2)}`), 'twice'],
		['points beside nothing visible', section(`nothing visible: x\n### en\n${point(1)}`), '0.22.0'],
		['nothing visible without a reason', section('nothing visible: '), '0.22.0'],
		['a point without a place', section('### en\n- **Thing.** Do it.'), '0.22.0'],
		['a link', section('### en\n- **Thing.** See [here](x). `Edit`'), '0.22.0'],
		['an address', section('### en\n- **Thing.** See https://example.org. `Edit`'), '0.22.0'],
		['an issue number', section('### en\n- **Thing.** Fixes #12. `Edit`'), '0.22.0'],
		['emphasis', section('### en\n- **Thing.** Very *good*. `Edit`'), '0.22.0'],
	])('refuses %s', (_name, text, names) => {
		expect(failure(text)).toThrow(WhatsNewError)
		expect(failure(text)).toThrow(names)
	})

	// spec: APP-007.2
	it('refuses a section that lacks a language or has another number of points in it', () => {
		const bilingual = (body: string) => section(body).replace('languages: en', 'languages: de, en')
		expect(failure(bilingual(`### de\n${point(1)}`))).toThrow('0.22.0: the block "### en" is missing')
		expect(failure(bilingual(`### de\n${point(1)}\n### en\n${point(1)}\n${point(2)}`))).toThrow('0.22.0: the languages have different numbers of points')
	})

	// spec: APP-007.3
	it('takes one to five points', () => {
		expect(parseWhatsNew(points(5)).sections[0]?.points.en).toHaveLength(5)
		expect(failure(points(6))).toThrow('0.22.0: more than 5 points')
	})

	// spec: APP-007.3
	it('takes 160 characters before the place and not one more', () => {
		const long = (length: number) => section(`### en\n- **Thing.** ${'x'.repeat(length - 'Thing. '.length)} \`Edit\``)
		expect(parseWhatsNew(long(160)).sections).toHaveLength(1)
		expect(failure(long(161))).toThrow('0.22.0: a point has 161 characters before the place, 160 at most')
	})
})

describe('versions', () => {
	it('orders them by number, not by text', () => {
		expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0)
		expect(compareVersions('2.10.0', '2.10.2')).toBeLessThan(0)
		expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
	})

	it.each(['', '1.0', 'v1.0.0', '1.0.0-rc1', '01.0.0'])('refuses "%s" as a version', (text) => {
		expect(isVersion(text)).toBe(false)
	})
})
