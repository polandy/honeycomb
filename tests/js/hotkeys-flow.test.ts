// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'
import { useEditKeys } from '../../src/edit/edit-keys-flow.ts'
import { hotkeyListener, keyCap, useCloseKey, useDialogHotkeys, useHotkeys } from '../../src/shared/hotkeys-flow.ts'

/** Dispatches a key on `target` (the body unless given) and returns whether it was handled. */
function press(listener: (event: KeyboardEvent) => void, key: string, fields: KeyboardEventInit = {}, target: HTMLElement = document.body) {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields })
	target.addEventListener('keydown', listener, { once: true })
	target.dispatchEvent(event)
	return event.defaultPrevented
}

describe('hotkeyListener', () => {
	// spec: KEYS-001.8
	it('runs the screen\'s handler and prevents the default only when it handled the key', () => {
		const close = vi.fn(() => false)
		const decide = vi.fn()
		const listener = hotkeyListener(() => ({ decide, close }), () => false)
		expect(press(listener, 'p')).toBe(true)
		expect(decide).toHaveBeenCalledWith({ kind: 'flag', flag: 'picked' }, false)
		expect(press(listener, 'Escape')).toBe(false)
		expect(close).toHaveBeenCalledOnce()
	})

	// spec: KEYS-001.8
	it('does nothing for a key with no handler on the screen, or with no screen', () => {
		expect(press(hotkeyListener(() => ({}), () => false), 'z')).toBe(false)
		expect(press(hotkeyListener(() => null, () => false), 'p')).toBe(false)
	})

	// spec: KEYS-001.4
	it('reads Caps Lock as auto-advance', () => {
		const decide = vi.fn()
		const event = new KeyboardEvent('keydown', { key: 'P', cancelable: true })
		event.getModifierState = (key: string) => key === 'CapsLock'
		hotkeyListener(() => ({ decide }), () => false)(event)
		expect(decide).toHaveBeenCalledWith({ kind: 'flag', flag: 'picked' }, true)
	})

	// spec: KEYS-001.8
	it('ignores keys typed into a field and keys already handled', () => {
		const decide = vi.fn()
		const listener = hotkeyListener(() => ({ decide }), () => false)
		const field = document.body.appendChild(document.createElement('input'))
		expect(press(listener, 'p', {}, field)).toBe(false)
		const handled = new KeyboardEvent('keydown', { key: 'p', cancelable: true })
		handled.preventDefault()
		listener(handled)
		expect(decide).not.toHaveBeenCalled()
		field.remove()
	})

	// spec: KEYS-001.8
	it('lets only the arrows and the zoom keys repeat while a key is held', () => {
		const decide = vi.fn()
		const next = vi.fn()
		const zoomIn = vi.fn()
		const close = vi.fn()
		const listener = hotkeyListener(() => ({ decide, next, 'zoom-in': zoomIn, close }), () => false)
		expect(press(listener, 'ArrowRight', { repeat: true })).toBe(true)
		expect(press(listener, '=', { repeat: true, ctrlKey: true })).toBe(true)
		expect(press(listener, 'p', { repeat: true })).toBe(true)
		expect(press(listener, 'Escape', { repeat: true })).toBe(true)
		expect(next).toHaveBeenCalledOnce()
		expect(zoomIn).toHaveBeenCalledOnce()
		expect(decide).not.toHaveBeenCalled()
		expect(close).not.toHaveBeenCalled()
	})

	// spec: KEYS-001.8
	it('ignores keys of an input method composition', () => {
		const decide = vi.fn()
		const listener = hotkeyListener(() => ({ decide }), () => false)
		expect(press(listener, 'p', { isComposing: true })).toBe(false)
		expect(decide).not.toHaveBeenCalled()
	})

	// spec: KEYS-001.8
	it('leaves Tab and Space to a focused control, but acts on them on the body or the screen', () => {
		const header = vi.fn()
		const listener = hotkeyListener(() => ({ header, next: header }), () => false)
		const button = document.body.appendChild(document.createElement('button'))
		const screen = document.body.appendChild(document.createElement('div'))
		screen.dataset.hotkeysScreen = ''
		expect(press(listener, 'Tab', {}, button)).toBe(false)
		expect(press(listener, ' ', {}, button)).toBe(false)
		expect(press(listener, 'Tab')).toBe(true)
		expect(press(listener, ' ', {}, screen)).toBe(true)
		expect(header).toHaveBeenCalledTimes(2)
		button.remove()
		screen.remove()
	})

	// spec: KEYS-001.8
	it('ignores keys while a modal dialog such as the toast Details is open, but not on a screen that is itself modal', () => {
		const decide = vi.fn()
		const listener = hotkeyListener(() => ({ decide }), () => false)
		const screen = document.createElement('div')
		screen.setAttribute('aria-modal', 'true')
		screen.dataset.hotkeysScreen = ''
		document.body.append(screen)
		expect(press(listener, 'p')).toBe(true)
		const details = document.createElement('div')
		details.setAttribute('aria-modal', 'true')
		document.body.append(details)
		expect(press(listener, 'p')).toBe(false)
		expect(decide).toHaveBeenCalledOnce()
		details.remove()
		expect(press(listener, 'p')).toBe(true)
		screen.remove()
	})

	// spec: LOUPE-005.13
	it('lets a dialog\'s own listener take the keys while that dialog is open, and the screen\'s stays blocked', () => {
		const screenDecide = vi.fn()
		const dialogDecide = vi.fn()
		const screen = hotkeyListener(() => ({ decide: screenDecide }), () => false)
		const dialog = hotkeyListener(() => ({ decide: dialogDecide }), () => false, true)
		const group = document.createElement('div')
		group.setAttribute('aria-modal', 'true')
		document.body.append(group)

		expect(press(screen, 'x')).toBe(false)
		expect(press(dialog, 'x')).toBe(true)
		expect(screenDecide).not.toHaveBeenCalled()
		expect(dialogDecide).toHaveBeenCalledWith({ kind: 'flag', flag: 'rejected' }, false)
		group.remove()
	})

	// spec: KEYS-001.7
	it('keeps a waiting g of the vi keys from one key to the next', () => {
		const first = vi.fn()
		const listener = hotkeyListener(() => ({ first }), () => true)
		expect(press(listener, 'g')).toBe(false)
		expect(press(listener, 'g')).toBe(true)
		expect(first).toHaveBeenCalledOnce()
	})
})

describe('a key that Nextcloud itself listens for', () => {
	/** As the header menus of Nextcloud do, on the window. */
	const nextcloud = (event: KeyboardEvent) => event.preventDefault()
	let unmount = () => undefined as void

	/** Runs `setup` in a component mounted after Nextcloud's own listener was added. */
	function mountAfterNextcloud(setup: () => void) {
		window.addEventListener('keydown', nextcloud)
		const app = createApp(defineComponent({ setup, render: () => null }))
		app.mount(document.createElement('div'))
		unmount = () => app.unmount()
	}
	const pressEscape = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

	afterEach(() => {
		unmount()
		window.removeEventListener('keydown', nextcloud)
	})

	// spec: KEYS-001.22
	it.each([
		['a screen', (close: () => void) => useHotkeys(() => ({ close }), () => false)],
		['a dialog', (close: () => void) => useDialogHotkeys(() => ({ close }))],
		['a close key', (close: () => void) => useCloseKey('escape', close)],
		['Edit', (close: () => void) => useEditKeys(() => null, new Proxy({}, { get: () => close }) as Parameters<typeof useEditKeys>[1])],
	])('still reaches %s, once, and no more after it is gone', (_name, use) => {
		const close = vi.fn()
		mountAfterNextcloud(() => use(close))
		pressEscape()
		expect(close).toHaveBeenCalledOnce()
		unmount()
		pressEscape()
		expect(close).toHaveBeenCalledOnce()
	})
})

describe('keyCap', () => {
	it('shows a key of the key map, Ctrl as ⌘ on a Mac', () => {
		expect(keyCap('pick')).toBe('P')
		expect(keyCap('shortcuts', 1)).toBe('?')
		expect(keyCap('undo', 0, true)).toBe('⌘+Z')
	})
})
