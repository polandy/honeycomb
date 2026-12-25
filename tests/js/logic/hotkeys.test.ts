// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HotkeyEvent, HotkeyState } from '../../../src/logic/hotkeys.ts'

import { describe, expect, it } from 'vitest'
import { editKeyAction, formatCaps, hotkey, KEYMAP, NO_HOTKEY_STATE, stepRating } from '../../../src/logic/hotkeys.ts'

const press = (key: string, fields: Partial<HotkeyEvent> = {}): HotkeyEvent => ({ key, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, capsLock: false, ...fields })
const action = (event: HotkeyEvent, state: HotkeyState = NO_HOTKEY_STATE) => hotkey(event, state).action
const VI: HotkeyState = { vi: true, pendingG: false }

describe('hotkey', () => {
	// spec: KEYS-001.21
	it('goes on with Space and back with Shift+Space, and leaves fit and 100 % to Z', () => {
		expect(action(press(' '))).toEqual({ kind: 'next' })
		expect(action(press(' ', { shiftKey: true }))).toEqual({ kind: 'previous' })
		expect(action(press(' ', { capsLock: true }))).toEqual({ kind: 'next' })
		expect(action(press('z'))).toEqual({ kind: 'zoom' })
		expect(action(press(' '), VI)).toEqual({ kind: 'next' })
	})

	// spec: KEYS-001.21
	it('lists Space and Shift+Space as the next and previous photo, and Z alone as zoom', () => {
		expect(KEYMAP.find((entry) => entry.id === 'zoom')!.caps).toEqual(['Z'])
		expect(KEYMAP.find((entry) => entry.id === 'space-next')!.caps).toEqual(['Space', 'Shift+Space'])
	})

	it.each([
		['p', 'picked'],
		['X', 'rejected'],
		['u', 'unflagged'],
		['`', 'picked'],
	// spec: KEYS-001.2
	])('flags by %s without advancing', (key, flag) => {
		expect(action(press(key))).toEqual({ kind: 'decide', intent: { kind: 'flag', flag }, advance: false })
	})

	// spec: LOUPE-004.1
	it.each([[',', 'rotate-left'], ['.', 'rotate-right'], ['<', 'rotate-left'], ['>', 'rotate-right']])('rotates by %s as %s', (key, kind) => {
		expect(action(press(key, { shiftKey: key === '<' || key === '>' }))).toEqual({ kind })
	})

	// spec: KEYS-001.4
	it('flags and advances with Shift or Caps Lock', () => {
		expect(action(press('X', { shiftKey: true }))).toEqual({ kind: 'decide', intent: { kind: 'flag', flag: 'rejected' }, advance: true })
		expect(action(press('U', { shiftKey: true }))).toEqual({ kind: 'decide', intent: { kind: 'flag', flag: 'unflagged' }, advance: true })
		expect(action(press('P', { capsLock: true }))).toEqual({ kind: 'decide', intent: { kind: 'flag', flag: 'picked' }, advance: true })
		expect(action(press('X', { capsLock: true }))).toEqual({ kind: 'decide', intent: { kind: 'flag', flag: 'rejected' }, advance: true })
	})

	// spec: DOWNLOAD-001.14
	it('downloads on D only, not on Shift+D, and Ctrl+D still selects none', () => {
		expect(action(press('d'))).toEqual({ kind: 'download' })
		expect(action(press('D', { shiftKey: true }))).toBeNull()
		expect(action(press('d', { ctrlKey: true }))).toEqual({ kind: 'select-none' })
	})

	// spec: KEYS-001.13, SERIES-001.10
	it('picks this and rejects the rest with Shift+P, also with Caps Lock on, and Shift+K no longer', () => {
		expect(action(press('P', { shiftKey: true }))).toEqual({ kind: 'pick-rest' })
		expect(action(press('p', { shiftKey: true, capsLock: true }))).toEqual({ kind: 'pick-rest' })
		expect(action(press('K', { shiftKey: true }))).toBeNull()
		expect(action(press('k'))).toBeNull()
	})

	// spec: SERIES-002.15
	it('jumps to the previous or next series with Alt+← and Alt+→, and leaves other Alt keys alone', () => {
		expect(action(press('ArrowLeft', { altKey: true }))).toEqual({ kind: 'previous-series' })
		expect(action(press('ArrowRight', { altKey: true }), VI)).toEqual({ kind: 'next-series' })
		expect(action(press('ArrowLeft', { altKey: true, shiftKey: true }))).toBeNull()
	})

	// spec: KEYS-001.17
	it('steps to the previous or next folder with Alt+↑ and Alt+↓, not with another modifier too', () => {
		expect(action(press('ArrowUp', { altKey: true }))).toEqual({ kind: 'previous-folder' })
		expect(action(press('ArrowDown', { altKey: true }), VI)).toEqual({ kind: 'next-folder' })
		expect(action(press('ArrowDown', { altKey: true, ctrlKey: true }))).toBeNull()
		expect(action(press('ArrowUp', { altKey: true, shiftKey: true }))).toBeNull()
	})

	// spec: BROWSE-003.14
	it('marks the folder done and opens the next with Alt+Shift+↓, not with Ctrl or ⌘ too', () => {
		expect(action(press('ArrowDown', { altKey: true, shiftKey: true }))).toEqual({ kind: 'done-next-folder' })
		expect(action(press('ArrowDown', { altKey: true, shiftKey: true }), VI)).toEqual({ kind: 'done-next-folder' })
		expect(action(press('ArrowDown', { altKey: true, shiftKey: true, ctrlKey: true }))).toBeNull()
		expect(action(press('ArrowDown', { altKey: true, shiftKey: true, metaKey: true }))).toBeNull()
	})

	// spec: GRID-004.3
	it('toggles the file names with Shift+J, with or without vi keys, but not with Caps Lock alone', () => {
		expect(action(press('J', { shiftKey: true }))).toEqual({ kind: 'file-names' })
		expect(action(press('J', { shiftKey: true }), VI)).toEqual({ kind: 'file-names' })
		expect(action(press('J', { capsLock: true }))).toBeNull()
		expect(action(press('J', { capsLock: true }), VI)).toEqual({ kind: 'down' })
	})

	// spec: KEYS-001.3
	it('rates by a digit, and by Shift and the digit key whatever the layout prints', () => {
		expect(action(press('3'))).toEqual({ kind: 'decide', intent: { kind: 'rating', rating: 3 }, advance: false })
		expect(action(press('§', { code: 'Digit3', shiftKey: true }))).toEqual({ kind: 'decide', intent: { kind: 'rating', rating: 3 }, advance: true })
		expect(action(press('0', { capsLock: true }))).toEqual({ kind: 'decide', intent: { kind: 'rating', rating: 0 }, advance: true })
		expect(action(press('^', { code: 'Digit6', shiftKey: true }))).toBeNull()
	})

	// spec: KEYS-001.3
	it('steps the rating by [ and ]', () => {
		expect(action(press('['))).toEqual({ kind: 'decide', intent: { kind: 'ratingStep', step: -1 }, advance: false })
		expect(action(press(']'))).toEqual({ kind: 'decide', intent: { kind: 'ratingStep', step: 1 }, advance: false })
	})

	// spec: KEYS-001.3
	it.each([['6', 'red'], ['7', 'yellow'], ['8', 'green'], ['9', 'blue']])('labels by %s', (key, colourLabel) => {
		expect(action(press(key))).toEqual({ kind: 'decide', intent: { kind: 'colourLabel', colourLabel }, advance: false })
	})

	// spec: KEYS-001.3
	it('toggles Keep RAW by R and never advances, not even with Caps Lock', () => {
		expect(action(press('R', { capsLock: true }))).toEqual({ kind: 'decide', intent: { kind: 'keepRaw' }, advance: false })
		expect(action(press('R', { shiftKey: true }))).toBeNull()
	})

	it.each([
		['ArrowLeft', 'previous'],
		['ArrowRight', 'next'],
		['ArrowUp', 'up'],
		['ArrowDown', 'down'],
		['Home', 'first'],
		['End', 'last'],
		['g', 'grid'],
		['e', 'loupe'],
		['z', 'zoom'],
		['f', 'fullscreen'],
		['Tab', 'header'],
		['i', 'info'],
		['\\', 'filter-bar'],
		['Escape', 'close'],
		['b', 'flag-buttons'],
		['?', 'shortcuts'],
		['Delete', 'delete'],
		['n', 'compare'],
		['s', 'lookalikes'],
		['m', 'move'],
		['c', 'copy'],
		['d', 'download'],
		['t', 'tag'],
		['/', 'search'],
	])('runs %j as %s', (key, kind) => {
		expect(action(press(key))).toEqual({ kind })
	})

	it.each([
		['a', {}, 'select-all'],
		['d', { metaKey: true }, 'select-none'],
		['l', {}, 'filters-off'],
		['z', {}, 'undo'],
		['Z', { shiftKey: true }, 'redo'],
		['=', {}, 'zoom-in'],
		['+', { shiftKey: true }, 'zoom-in'],
		['-', {}, 'zoom-out'],
		['/', {}, 'shortcuts'],
		['/', { shiftKey: true }, 'shortcuts'],
		['Backspace', {}, 'review-rejects'],
		['Backspace', { metaKey: true }, 'review-rejects'],
	])('runs Ctrl+%s %o as %s', (key, fields, kind) => {
		expect(action(press(key, { ctrlKey: true, ...fields }))).toEqual({ kind })
	})

	it.each([
		press('a', { ctrlKey: true, shiftKey: true }),
		press('k', { ctrlKey: true }),
		press('p', { altKey: true }),
		press('ArrowRight', { shiftKey: true }),
		press('Tab', { shiftKey: true }),
		press('Backspace'),
		press('Delete', { shiftKey: true }),
		press('h'),
	// spec: KEYS-001.8
	])('leaves %o alone', (event) => {
		expect(action(event)).toBeNull()
	})

	// spec: KEYS-001.8
	it('leaves a lone modifier alone and keeps a waiting g', () => {
		const state = { vi: true, pendingG: true }
		expect(hotkey(press('Shift'), state)).toEqual({ action: null, state })
	})

	describe('with vi keys', () => {
		// spec: KEYS-001.7
		it.each([['h', 'previous'], ['l', 'next'], ['j', 'down'], ['k', 'up'], ['G', 'last']])('runs %s as %s', (key, kind) => {
			expect(action(press(key, { shiftKey: key === 'G' }), VI)).toEqual({ kind })
		})

		// spec: KEYS-001.15
		it('searches by / and toggles the filter bar by \\ as without them', () => {
			expect(action(press('/'), VI)).toEqual({ kind: 'search' })
			expect(action(press('\\'), VI)).toEqual({ kind: 'filter-bar' })
		})

		// spec: KEYS-001.7
		it('goes to the first photo by g g, the first g waiting without a timeout', () => {
			const first = hotkey(press('g'), VI)
			expect(first).toEqual({ action: null, state: { vi: true, pendingG: true } })
			expect(hotkey(press('g'), first.state)).toEqual({ action: { kind: 'first' }, state: VI })
		})

		// spec: KEYS-001.7
		it('drops a waiting g on any other key, which acts as usual', () => {
			expect(hotkey(press('p'), { vi: true, pendingG: true })).toEqual({ action: { kind: 'decide', intent: { kind: 'flag', flag: 'picked' }, advance: false }, state: VI })
			expect(hotkey(press('z', { ctrlKey: true }), { vi: true, pendingG: true })).toEqual({ action: { kind: 'undo' }, state: VI })
		})

		// spec: KEYS-001.7
		it('keeps the other keys and the plain arrows', () => {
			expect(action(press('x'), VI)).toEqual({ kind: 'decide', intent: { kind: 'flag', flag: 'rejected' }, advance: false })
			expect(action(press('Escape'), VI)).toEqual({ kind: 'close' })
			expect(action(press('H', { shiftKey: true }), VI)).toBeNull()
		})

		// spec: KEYS-001.13
		it('keeps Shift+P for the series, and k moves up', () => {
			expect(action(press('P', { shiftKey: true }), VI)).toEqual({ kind: 'pick-rest' })
			expect(action(press('k'), VI)).toEqual({ kind: 'up' })
			expect(action(press('n'), VI)).toEqual({ kind: 'compare' })
		})
	})
})

describe('stepRating', () => {
	// spec: KEYS-001.3, KEYS-001.6
	it('steps within 0 to 5 and starts a mixed rating at 0', () => {
		expect(stepRating(3, 1)).toBe(4)
		expect(stepRating(5, 1)).toBe(5)
		expect(stepRating(0, -1)).toBe(0)
		expect(stepRating(undefined, 1)).toBe(1)
	})
})

describe('KEYMAP', () => {
	// spec: KEYS-001.1
	it('names every action once', () => {
		const ids = KEYMAP.map((entry) => entry.id)
		expect(new Set(ids).size).toBe(ids.length)
	})

	// spec: MOVE-004.1
	it('lists M for the move dialog', () => {
		expect(KEYMAP.find((entry) => entry.id === 'move')?.caps).toEqual(['M'])
	})

	// spec: DOWNLOAD-001.14
	it('lists D for the download and nothing else for it', () => {
		expect(KEYMAP.filter((entry) => entry.id.startsWith('download')).map((entry) => [entry.id, entry.caps])).toEqual([['download', ['D']]])
	})

	// spec: TAGS-003.1
	it('lists T for the tag entry', () => {
		expect(KEYMAP.find((entry) => entry.id === 'tag')?.caps).toEqual(['T'])
	})

	// spec: KEYS-001.13
	it('lists Shift+P for pick-rest and only Shift+X and Shift+U for flag and advance, with no key twice outside the vi keys and those inside Edit', () => {
		expect(KEYMAP.find((entry) => entry.id === 'pick-rest')?.caps).toEqual(['Shift+P'])
		expect(KEYMAP.find((entry) => entry.id === 'flag-next')?.caps).toEqual(['Shift+X', 'Shift+U'])
		const caps = KEYMAP.filter((entry) => !['vi', 'edit'].includes(entry.group) || entry.id === 'edit').flatMap((entry) => entry.caps)
		expect(caps.filter((cap, at) => caps.indexOf(cap) !== at)).toEqual([])
	})

	// spec: KEYS-001.14
	it('lists / for the search among the filter keys, and no vi key for the filter bar', () => {
		expect(KEYMAP.find((entry) => entry.id === 'search')).toEqual({ id: 'search', group: 'filter', caps: ['/'] })
		expect(KEYMAP.filter((entry) => entry.caps.includes('/')).map((entry) => entry.id)).toEqual(['search'])
	})

	// spec: GRID-004.3
	// spec: EDIT-008.1, KEYS-001.1
	it('exports by Shift+S, in the loupe and inside Edit, and leaves S alone to the copies and similar photos', () => {
		expect(action(press('S', { shiftKey: true }))).toEqual({ kind: 'export' })
		expect(action(press('s'))).toEqual({ kind: 'lookalikes' })
		const inEdit = (fields: Partial<HotkeyEvent>) => editKeyAction(press('s', fields))
		expect(inEdit({ key: 'S', shiftKey: true })).toBe('export')
		expect([inEdit({}), inEdit({ key: 'S', shiftKey: true, ctrlKey: true })]).toEqual([null, null])
		expect(KEYMAP.find((entry) => entry.id === 'export')).toEqual({ id: 'export', group: 'edit', caps: ['Shift+S'] })
	})

	it('lists Shift+J for the file names among the views', () => {
		expect(KEYMAP.find((entry) => entry.id === 'file-names')).toEqual({ id: 'file-names', group: 'views', caps: ['Shift+J'] })
	})

	// spec: KEYS-001.12
	it('shows Ctrl as the command key on a Mac', () => {
		expect(formatCaps('Ctrl+Shift+Z', false)).toBe('Ctrl+Shift+Z')
		expect(formatCaps('Ctrl+Shift+Z', true)).toBe('⌘+Shift+Z')
		expect(formatCaps('P', true)).toBe('P')
	})
})

describe('V', () => {
	// spec: KEYS-001.21
	it('toggles the view, with vi keys and Caps Lock too, and not with Ctrl; with Shift it pastes settings', () => {
		const action = (fields: Partial<HotkeyEvent>, vi = false) => hotkey(press('v', fields), { ...NO_HOTKEY_STATE, vi }).action

		expect(action({})).toEqual({ kind: 'toggle-view' })
		expect(action({}, true)).toEqual({ kind: 'toggle-view' })
		expect(action({ capsLock: true })).toEqual({ kind: 'toggle-view' })
		expect(action({ shiftKey: true })).toEqual({ kind: 'paste-settings' })
		expect(action({ ctrlKey: true })).toBeNull()
		expect(KEYMAP.filter((entry) => entry.caps.includes('V'))).toEqual([{ id: 'toggle-view', group: 'views', caps: ['V'] }])
	})
})

describe('the key that holds Before', () => {
	const event = (fields: Partial<HotkeyEvent>): HotkeyEvent => ({ key: 'y', code: 'KeyY', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, capsLock: false, ...fields })

	// spec: EDIT-004.15
	it('is Y inside Edit, with Caps Lock too, and no other with a modifier', () => {
		expect(editKeyAction(event({}))).toBe('before')
		expect(editKeyAction(event({ key: 'Y' }))).toBe('before')
		expect(editKeyAction(event({ shiftKey: true }))).toBeNull()
		expect(editKeyAction(event({ ctrlKey: true }))).toBeNull()
		expect(editKeyAction(event({ altKey: true }))).toBeNull()
	})
})
