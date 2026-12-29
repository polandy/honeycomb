// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HotkeyCommand, HotkeyIntent } from '../logic/hotkeys.ts'

import { onBeforeUnmount, onMounted } from 'vue'
import { formatCaps, hotkey, KEYMAP } from '../logic/hotkeys.ts'

/** What a screen's keys act on; a handler that returns false did not handle its key. */
export type HotkeyHandlers = {
	readonly decide?: (intent: HotkeyIntent, advance: boolean) => boolean | void
} & { readonly [C in HotkeyCommand]?: () => boolean | void }

/** The event every key listener here hears on the document, ahead of Nextcloud's own on the window, which prevent its default (KEYS-001.22). */
export const KEYDOWN = 'keydown'

/** Whether a key goes to a text field rather than to the screen. */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/** Whether Tab and Space belong to the screen: on the page body or the screen's own element, not on a focused control. */
const onScreen = (target: EventTarget | null) => !(target instanceof HTMLElement) || target === document.body || target.dataset.hotkeysScreen !== undefined

/** Whether a dialog that is not a hotkey screen is open and so owns the keys. */
const dialogOpen = () => document.querySelector('[aria-modal="true"]:not([data-hotkeys-screen])') !== null

/** The commands a held key repeats: moving between photos and zooming. */
const REPEATING: ReadonlySet<string> = new Set<HotkeyCommand>(['previous', 'next', 'up', 'down', 'zoom-in', 'zoom-out'])

/** The keydown listener that resolves a key through the key map and runs the handler the screen supplies; `inDialog` for a dialog's own keys, else an open dialog owns them. */
export function hotkeyListener(handlers: () => HotkeyHandlers | null, vi: () => boolean, inDialog = false) {
	let pendingG = false
	return (event: KeyboardEvent) => {
		if (event.defaultPrevented || event.isComposing || (!inDialog && dialogOpen()) || isTyping(event.target) || ((event.key === 'Tab' || event.key === ' ') && !onScreen(event.target))) {
			return
		}
		const resolved = hotkey({ key: event.key, code: event.code, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey, capsLock: event.getModifierState('CapsLock') }, { vi: vi(), pendingG })
		pendingG = resolved.state.pendingG
		const action = resolved.action
		const screen = handlers()
		if (action === null || screen === null) {
			return
		}
		if (event.repeat && !REPEATING.has(action.kind)) {
			event.preventDefault()
			return
		}
		const handler = action.kind === 'decide' ? screen.decide?.bind(null, action.intent, action.advance) : screen[action.kind]
		if (handler !== undefined && handler() !== false) {
			event.preventDefault()
		}
	}
}

/** The one keydown listener of the app, for the screen `handlers` returns. */
export function useHotkeys(handlers: () => HotkeyHandlers | null, vi: () => boolean) {
	const listener = hotkeyListener(handlers, vi)
	onMounted(() => document.addEventListener(KEYDOWN, listener))
	onBeforeUnmount(() => document.removeEventListener(KEYDOWN, listener))
}

/** The key map's keys of a dialog while the calling component is mounted: its handlers run while the dialog is open, without the vi keys (LOUPE-005.13). */
export function useDialogHotkeys(handlers: () => HotkeyHandlers) {
	const listener = hotkeyListener(handlers, () => false, true)
	onMounted(() => document.addEventListener(KEYDOWN, listener))
	onBeforeUnmount(() => document.removeEventListener(KEYDOWN, listener))
}

/** Runs `close` on a plain press of `key` while the calling component is mounted, unless a text field has the key (LOUPE-005.6). */
export function useCloseKey(key: string, close: () => void) {
	const listener = (event: KeyboardEvent) => {
		if (!event.defaultPrevented && event.key.toLowerCase() === key && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target)) {
			event.preventDefault()
			close()
		}
	}
	onMounted(() => document.addEventListener(KEYDOWN, listener))
	onBeforeUnmount(() => document.removeEventListener(KEYDOWN, listener))
}

/** Whether the keyboard has ⌘ in place of Ctrl. */
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)

/** A key cap of the key map as shown, e.g. `keyCap('pick')` is "P". */
export function keyCap(id: string, at = 0, mac = isMac()): string {
	return formatCaps(KEYMAP.find((entry) => entry.id === id)!.caps[at]!, mac)
}
