// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { defaultExportName, exportNameError, freeName, pairsWithRaw } from '../../../../src/logic/edit/export-name.ts'

describe('defaultExportName', () => {
	it('says whether the copy is edited', () => {
		expect(defaultExportName('a', true)).toBe('a-edited')
		expect(defaultExportName('a', false)).toBe('a-export')
	})
})

describe('freeName', () => {
	// spec: EDIT-008.5
	it.each([
		['a', [], 'a'],
		['a', ['b.jpg', 'a.png', 'a-2.jpg'], 'a'],
		['a', ['a.jpg'], 'a-2'],
		['a', ['a.jpg', 'a-2.jpg'], 'a-3'],
		['a', ['a.jpg', ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `a-${n}.jpg`)], 'a-10'],
		['a', ['a.jpg', 'a-3.jpg'], 'a-2'],
		['a-2', ['a-2.jpg'], 'a-3'],
		['a-9', ['a-9.jpg'], 'a-10'],
		['a-9', ['a-9.jpg', 'a-10.jpg'], 'a-11'],
		['DSC_0412', ['DSC_0412.JPG', 'DSC_0412.NEF'], 'DSC_0412-2'],
		['Ähre', ['ÄHRE.JPG', 'ähre-2.jpg'], 'Ähre-3'],
	])('gives %s beside %j the name %s', (name, taken, free) => {
		expect(freeName(name, new Set(taken))).toBe(free)
	})

	// spec: EDIT-008.5
	it.each([
		['a camera number', 'DSC-0412', 'DSC-0412-2'],
		['a zero', 'a-0', 'a-0-2'],
		['a number too long to count exactly', 'a-9999999999999999', 'a-9999999999999999-2'],
		['a name that is only a number', '7', '7-2'],
	])('does not take %s for a counter', (_case, name, free) => {
		expect(freeName(name, new Set([`${name}.jpg`]))).toBe(free)
	})
})

describe('the name of a RAW', () => {
	// spec: EDIT-008.18
	it.each([
		['free and a RAW\'s', 'IMG_1', [], true],
		['another letter case', 'img_1', ['other.jpg'], true],
		['an umlaut in another case', 'ähre', [], true],
		['taken already, so the copy gets a counter', 'IMG_1', ['img_1.JPG'], false],
		['another name', 'IMG_1-edited', [], false],
		['a longer number', 'IMG_10', [], false],
	])('is told for a name that is %s', (_what, name, taken, pairs) => {
		expect(pairsWithRaw(name, { taken: new Set(taken), raws: new Set(['img_1', 'ähre']) })).toBe(pairs)
	})

	// spec: EDIT-008.18
	it.each([
		['the name itself', 'a', [], ['a'], 'a-2'],
		['a counter', 'a', ['a.jpg'], ['a-2'], 'a-3'],
		['a counter in another case, past nine', 'A', ['a.jpg'], [2, 3, 4, 5, 6, 7, 8, 9].map((n) => `a-${n}`), 'A-10'],
		['nothing, beside a RAW of another name', 'a', [], ['b'], 'a'],
	])('is skipped by the counter: %s', (_what, name, taken, raws, free) => {
		expect(freeName(name, new Set(taken), new Set(raws))).toBe(free)
	})
})

describe('freeName at the longest name', () => {
	/** The bytes of the file name the copy gets. */
	const fileBytes = (name: string): number => new TextEncoder().encode(`${name}.jpg`).length

	// spec: EDIT-008.5
	it.each([
		['letters', 'a'.repeat(246), [], `${'a'.repeat(244)}-2`],
		['a shortened name that is taken too', 'a'.repeat(246), [`${'a'.repeat(244)}-2.JPG`], `${'a'.repeat(244)}-3`],
		['a counter that gets a digit', `${'a'.repeat(244)}-9`, [], `${'a'.repeat(243)}-10`],
		['two-byte characters', `a${'ä'.repeat(122)}b`, [], `a${'ä'.repeat(121)}-2`],
		['four-byte characters', `ab${'\u{1F600}'.repeat(61)}`, [], `ab${'\u{1F600}'.repeat(60)}-2`],
	])('shortens %s by whole characters to make room', (_case, name, taken, free) => {
		expect(exportNameError(name)).toBeNull()
		expect(freeName(name, new Set([`${name}.jpg`, ...taken]))).toBe(free)
		expect(fileBytes(free)).toBeLessThanOrEqual(250)
	})

	// spec: EDIT-008.5
	it('keeps a name that fits exactly and shortens a longer one', () => {
		expect(freeName('a'.repeat(246), new Set())).toBe('a'.repeat(246))
		expect(freeName('a'.repeat(300), new Set())).toBe('a'.repeat(246))
	})
})

describe('exportNameError', () => {
	// spec: EDIT-008.6
	it.each(['a', 'DSC_0412-edited', 'a.b', ' a', 'Ähre (1) & co', 'a\u0085', 'a'.repeat(246), `${'a'.repeat(244)}ä`])('accepts %j', (name) => {
		expect(exportNameError(name)).toBeNull()
	})

	// spec: EDIT-008.6
	it.each(['', ' ', ' \t '])('calls %j empty', (name) => {
		expect(exportNameError(name)).toBe('empty')
	})

	// spec: EDIT-008.6
	it.each([...'/\\:*?"<>|\0\n\u001F\u007F'])('refuses the character %j', (character) => {
		expect(exportNameError(`a${character}b`)).toBe('character')
	})

	// spec: EDIT-008.6
	it.each(['.a', '.', 'a.', 'a '])('refuses a dot or a space at the edge of %j', (name) => {
		expect(exportNameError(name)).toBe('character')
	})

	// spec: EDIT-008.6
	it.each([['letters', 'a'.repeat(247)], ['an umlaut of two bytes', `${'a'.repeat(245)}ä`]])('refuses 251 bytes with the ending, of %s', (_case, name) => {
		expect(exportNameError(name)).toBe('too-long')
	})
})
