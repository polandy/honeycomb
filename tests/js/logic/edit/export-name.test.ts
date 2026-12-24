// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { defaultExportName, exportNameError, freeName } from '../../../../src/logic/edit/export-name.ts'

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

describe('exportNameError', () => {
	// spec: EDIT-008.6
	it.each(['a', 'DSC_0412-edited', 'a.b', ' a', 'Ähre (1) & co', 'a'.repeat(246), `${'a'.repeat(244)}ä`])('accepts %j', (name) => {
		expect(exportNameError(name)).toBeNull()
	})

	// spec: EDIT-008.6
	it.each(['', ' ', ' \t '])('calls %j empty', (name) => {
		expect(exportNameError(name)).toBe('empty')
	})

	// spec: EDIT-008.6
	it.each([...'/\\:*?"<>|\0\n\u001F\u007F\u0085'])('refuses the character %j', (character) => {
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
