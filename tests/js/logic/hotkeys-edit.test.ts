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
			['copy-settings', ['Shift+C']],
			['paste-settings', ['Shift+V']],
			['export', ['Shift+S']],
			['edit-auto', ['A']],
			['edit-step', ['←', '→']],
			['edit-before', ['Y']],
			['edit-zoom', ['Z']],
			['edit-done', ['Enter', 'Esc']],
		])
	})
})

describe('the keys of copy and paste', () => {
	// spec: EDIT-006.8, EDIT-006.13, KEYS-001.1
	it.each([['C', 'copy-settings'], ['V', 'paste-settings']] as const)('Shift+%s is %s in the loupe and in Edit, and nothing else with it', (key, action) => {
		expect(hotkey(press(key, SHIFT), NO_HOTKEY_STATE).action).toEqual({ kind: action })
		expect(hotkey(press(key, SHIFT), { vi: true, pendingG: false }).action).toEqual({ kind: action })
		expect(editKeyAction(press(key, SHIFT))).toBe(action)
		expect(editKeyAction(press(key.toLowerCase()))).toBeNull()
		expect(editKeyAction(press(key, { ...SHIFT, ...CTRL }))).toBeNull()
		expect(hotkey(press(key, { ...SHIFT, ...CTRL }), NO_HOTKEY_STATE).action).toBeNull()
	})

	it('leaves C and V alone their own', () => {
		expect(hotkey(press('c'), NO_HOTKEY_STATE).action).toEqual({ kind: 'copy' })
		expect(hotkey(press('v'), NO_HOTKEY_STATE).action).toEqual({ kind: 'toggle-view' })
	})
})

describe('the key of the info overlay', () => {
	// spec: EDIT-009.1, KEYS-001.1
	it('is Shift+I in the loupe and in Edit, while I alone stays the info panel', () => {
		expect(hotkey(press('I', SHIFT), NO_HOTKEY_STATE).action).toEqual({ kind: 'info-overlay' })
		expect(hotkey(press('I', SHIFT), { vi: true, pendingG: false }).action).toEqual({ kind: 'info-overlay' })
		expect(editKeyAction(press('I', SHIFT))).toBe('info-overlay')
		expect(hotkey(press('i'), NO_HOTKEY_STATE).action).toEqual({ kind: 'info' })
		expect(hotkey(press('I', { capsLock: true }), NO_HOTKEY_STATE).action).toEqual({ kind: 'info' })
		expect(editKeyAction(press('i'))).toBeNull()
		expect(KEYMAP.find(({ id }) => id === 'info-overlay')).toEqual({ id: 'info-overlay', group: 'views', caps: ['Shift+I'] })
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
