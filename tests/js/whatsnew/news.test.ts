// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { everyRelease, headingOf, newsAfterUpdate, placeOf, readWhatsNew } from '../../../src/whatsnew/news.ts'
import { parseWhatsNew } from '../../../src/whatsnew/whatsnew.ts'

const file = (...sections: string[]) => `# What's new\nlanguages: en\nsince: 0.22.0\n\n${sections.join('\n\n')}\n`
const released = (version: string, count = 1) => `## ${version}\n### en\n${Array.from({ length: count }, (_, i) => `- **Point ${i + 1}.** In ${version}. \`Edit\``).join('\n')}`
const silent = (version: string) => `## ${version}\nnothing visible: internals`
const whatsNew = parseWhatsNew(file(released('0.26.0'), released('0.25.0', 5), released('0.24.0'), silent('0.23.0'), released('0.22.0')))
const shown = (running: string, seen: string | null) => newsAfterUpdate(whatsNew, running, seen).sections.map((s) => s.version)

describe('newsAfterUpdate', () => {
	// spec: APP-007.4
	it('shows nothing on first use and stores the running version', () => {
		expect(newsAfterUpdate(whatsNew, '0.25.0', null)).toEqual({ sections: [], seen: '0.25.0' })
	})

	// spec: APP-007.4
	it('takes a seen value that is no version as none', () => {
		expect(newsAfterUpdate(whatsNew, '0.25.0', 'yes')).toEqual({ sections: [], seen: '0.25.0' })
	})

	// spec: APP-007.5
	it('shows the sections after the seen version up to the running one, newest first', () => {
		expect(shown('0.25.0', '0.22.0')).toEqual(['0.25.0', '0.24.0'])
		expect(newsAfterUpdate(whatsNew, '0.25.0', '0.22.0').seen).toBe('0.25.0')
	})

	// spec: APP-007.5
	it('shows at most three versions and three points of each', () => {
		const news = newsAfterUpdate(whatsNew, '0.26.0', '0.21.0')
		expect(news.sections.map((s) => s.version)).toEqual(['0.26.0', '0.25.0', '0.24.0'])
		expect(news.sections[1]?.points.map((p) => p.title)).toEqual(['Point 1.', 'Point 2.', 'Point 3.'])
		expect(news.seen).toBe('0.26.0')
	})

	// spec: APP-007.5
	it('orders versions by number', () => {
		const ten = parseWhatsNew(file(released('0.9.0'), released('0.10.0')))
		expect(newsAfterUpdate(ten, '0.10.0', '0.8.0').sections.map((s) => s.version)).toEqual(['0.10.0', '0.9.0'])
		expect(newsAfterUpdate(ten, '0.10.0', '0.9.0').sections.map((s) => s.version)).toEqual(['0.10.0'])
	})

	// spec: APP-007.6
	it.each(['0.25.0', '0.26.0'])('shows nothing and keeps seen %s when the running version is not newer', (seen) => {
		expect(newsAfterUpdate(whatsNew, '0.25.0', seen)).toEqual({ sections: [], seen })
	})

	// spec: APP-007.6
	it('shows nothing twice after a rollback and the update again', () => {
		const rolledBack = newsAfterUpdate(whatsNew, '0.24.0', '0.25.0')
		expect(newsAfterUpdate(whatsNew, '0.25.0', rolledBack.seen).sections).toEqual([])
	})

	// spec: APP-007.7
	it('shows nothing for a release with nothing to see, or without a section, and moves seen on', () => {
		expect(newsAfterUpdate(whatsNew, '0.23.0', '0.22.0')).toEqual({ sections: [], seen: '0.23.0' })
		expect(newsAfterUpdate(whatsNew, '0.26.1', '0.26.0')).toEqual({ sections: [], seen: '0.26.1' })
	})

	// spec: APP-007.7
	it('still shows a skipped version when the running one has no section', () => {
		expect(shown('0.26.1', '0.25.0')).toEqual(['0.26.0'])
	})

	// spec: APP-007.8
	it('ignores sections above the running version', () => {
		expect(shown('0.24.0', '0.22.0')).toEqual(['0.24.0'])
	})

	// spec: APP-007.9
	it('shows nothing for a file it cannot read, and leaves a seen value alone', () => {
		expect(newsAfterUpdate(null, '0.25.0', '0.22.0')).toEqual({ sections: [], seen: '0.22.0' })
		expect(newsAfterUpdate(null, '0.25.0', null)).toEqual({ sections: [], seen: '0.25.0' })
	})

	// spec: APP-007.9
	it('shows nothing when the running version is unknown', () => {
		expect(newsAfterUpdate(whatsNew, '', '0.22.0')).toEqual({ sections: [], seen: '0.22.0' })
		expect(newsAfterUpdate(whatsNew, '', null)).toEqual({ sections: [], seen: null })
	})
})

describe('readWhatsNew', () => {
	// spec: APP-007.9
	it('answers null for a file it cannot read', () => {
		expect(readWhatsNew('<html>')).toBeNull()
		expect(readWhatsNew(file(released('0.22.0')))?.sections).toHaveLength(1)
	})
})

describe('everyRelease', () => {
	// spec: APP-007.14
	it('lists the releases with points up to the running one, newest first and with every point', () => {
		expect(everyRelease(whatsNew, '0.25.0').map(({ version, points }) => [version, points.length])).toEqual([['0.25.0', 5], ['0.24.0', 1], ['0.22.0', 1]])
	})

	// spec: APP-007.14
	it('orders by number whatever the order of the file', () => {
		const mixed = parseWhatsNew(file(released('0.9.0'), released('0.10.0')))
		expect(everyRelease(mixed, '0.10.0').map(({ version }) => version)).toEqual(['0.10.0', '0.9.0'])
	})

	// spec: APP-007.9
	it('lists nothing without a readable file or a known version, or before the first section', () => {
		expect([everyRelease(null, '0.25.0'), everyRelease(whatsNew, ''), everyRelease(whatsNew, '0.21.0')]).toEqual([[], [], []])
	})
})

describe('a point on the screen', () => {
	// spec: APP-007.5
	it('drops the full stop of its heading only', () => {
		expect(headingOf({ title: 'Crop to 16.9.', text: 'x', place: 'Edit' })).toBe('Crop to 16.9')
		expect(headingOf({ title: 'Is it live?', text: 'x', place: 'Edit' })).toBe('Is it live?')
	})

	// spec: APP-007.5
	it('writes its place as the app writes a way, and none for everywhere', () => {
		expect(placeOf({ title: 'x', text: 'x', place: 'Loupe > Edit > Crop' })).toBe('Loupe › Edit › Crop')
		expect(placeOf({ title: 'x', text: 'x', place: 'everywhere' })).toBeNull()
	})
})
