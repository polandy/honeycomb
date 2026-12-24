// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HotkeyEvent } from '../../../src/logic/hotkeys.ts'

import { describe, expect, it } from 'vitest'
import { editKeyAction, hotkey, KEYMAP, NO_HOTKEY_STATE } from '../../../src/logic/hotkeys.ts'

const press = (key: string, held: Partial<HotkeyEvent> = {}): HotkeyEvent => ({ key, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, capsLock: false, ...held })
const SHIFT = { shiftKey: true }
const CTRL = { ctrlKey: true }

describe('the key that opens Edit', () => {
	// spec: EDIT-004.1
	it('is Shift+E, while E alone still opens the loupe', () => {
		expect(hotkey(press('E', SHIFT), NO_HOTKEY_STATE).action).toEqual({ kind: 'edit' })
		expect(hotkey(press('e'), NO_HOTKEY_STATE).action).toEqual({ kind: 'loupe' })
	})

	// spec: KEYS-001.1
	it('stands with the keys inside Edit in a group of its own', () => {
		expect(KEYMAP.filter(({ group }) => group === 'edit').map(({ id, caps }) => [id, caps])).toEqual([
			['edit', ['Shift+E']],
			['edit-auto', ['A']],
			['edit-step', ['←', '→']],
			['edit-before', ['Y']],
			['edit-zoom', ['Z']],
			['edit-done', ['Enter', 'Esc']],
		])
	})
})

describe('editKeyAction', () => {
	// spec: EDIT-003.1, EDIT-004.8, EDIT-004.9, EDIT-004.11
	it.each([
		['a', {}, 'edit-auto'],
		['A', { capsLock: true }, 'edit-auto'],
		['z', CTRL, 'undo'],
		['z', { metaKey: true }, 'undo'],
		['Z', { ...CTRL, ...SHIFT }, 'redo'],
		['z', {}, 'zoom'],
		['Enter', {}, 'done'],
		['Escape', {}, 'done'],
		['ArrowLeft', {}, 'previous'],
		['ArrowRight', {}, 'next'],
	] as const)('%s with %o is %s', (key, held, action) => {
		expect(editKeyAction(press(key, held))).toBe(action)
	})

	// spec: EDIT-004.1
	it.each([
		['p', {}],
		['x', {}],
		['u', {}],
		['`', {}],
		['5', {}],
		['6', {}],
		['r', {}],
		['g', {}],
		['Delete', {}],
		['ArrowUp', {}],
		['A', SHIFT],
		['a', CTRL],
		['Enter', CTRL],
		['ArrowRight', { altKey: true }],
		['z', { altKey: true }],
		['E', SHIFT],
	] as const)('%s with %o does nothing', (key, held) => {
		expect(editKeyAction(press(key, held))).toBeNull()
	})
})
