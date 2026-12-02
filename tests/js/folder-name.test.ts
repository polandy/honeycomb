// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { folderNameProblem } from '../../src/logic/folder-name.ts'

describe('folderNameProblem', () => {
	// spec: MOVE-005.15
	it.each([
		['Wedding 2026'],
		['Müller'],
		['a.b'],
		['2.10'],
		['a'.repeat(255)],
		['a\u0085'],
		['\u180Ea'],
	])('accepts %s', (name) => {
		expect(folderNameProblem(name)).toBeNull()
	})

	// spec: MOVE-005.15
	it.each([
		[''],
		['   '],
		['\u00A0'],
	])('calls %j empty', (name) => {
		expect(folderNameProblem(name)).toBe('empty')
	})

	// spec: MOVE-005.15
	it.each([
		['a/b'],
		['a\\b'],
		['a:b'],
		['a*b'],
		['a?b'],
		['a"b'],
		['a<b'],
		['a>b'],
		['a|b'],
		['a\nb'],
		['a\u0000b'],
		['.'],
		['..'],
		['.hidden'],
		[' a'],
		['a '],
		['\u00A0a'],
		['a\u3000'],
		['a\uFEFF'],
		['a'.repeat(256)],
	])('calls %j invalid', (name) => {
		expect(folderNameProblem(name)).toBe('invalid')
	})
})
