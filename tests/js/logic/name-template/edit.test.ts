// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { addJobToName, insertToken, TOKEN_CHIPS } from '../../../../src/logic/name-template/edit.ts'
import { parseNameTemplate } from '../../../../src/logic/name-template/parse.ts'

describe('insertToken', () => {
	// spec: MOVE-004.26
	it('puts the token at the caret and the caret after it', () => {
		expect(insertToken('{name}.{ext}', 6, '{job}')).toEqual({ text: '{name}{job}.{ext}', caret: 11 })
		expect(insertToken('{name}.{ext}', 0, '{job}')).toEqual({ text: '{job}{name}.{ext}', caret: 5 })
	})

	// spec: MOVE-004.26
	it('puts it before the final .{ext} when the caret is inside or after it', () => {
		expect(insertToken('{name}.{ext}', 12, '{seq:3}')).toEqual({ text: '{name}{seq:3}.{ext}', caret: 13 })
		expect(insertToken('{name}.{ext:lower}', 8, '{job}')).toEqual({ text: '{name}{job}.{ext:lower}', caret: 11 })
	})

	// spec: MOVE-004.26
	it('takes the last .{ext} and appends to a template without one', () => {
		expect(insertToken('{ext}.{name}.{ext}', 18, '{job}')).toEqual({ text: '{ext}.{name}{job}.{ext}', caret: 17 })
		expect(insertToken('{name}', 6, '{job}')).toEqual({ text: '{name}{job}', caret: 11 })
		expect(insertToken('', 0, '{job}')).toEqual({ text: '{job}', caret: 5 })
	})
})

describe('addJobToName', () => {
	// spec: MOVE-005.5
	it('puts _{job} before the final .{ext}, or at the end without one', () => {
		expect(addJobToName('{date:%Y}/{name}.{ext}')).toBe('{date:%Y}/{name}_{job}.{ext}')
		expect(addJobToName('{name}.{ext:upper}')).toBe('{name}_{job}.{ext:upper}')
		expect(addJobToName('{name}')).toBe('{name}_{job}')
	})
})

describe('TOKEN_CHIPS', () => {
	// spec: MOVE-004.26
	it('offers each token once, each valid in a name', () => {
		expect(TOKEN_CHIPS).toEqual(['{date:%Y-%m-%d}', '{date:%Y%m%d}', '{date:%H%M%S}', '{job}', '{number}', '{seq:3}', '{name}', '{camera}', '{make}'])
		expect(TOKEN_CHIPS.every((token) => parseNameTemplate(`${token}.{ext}`).ok)).toBe(true)
	})
})
