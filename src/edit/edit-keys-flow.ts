// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditKeyAction } from '../logic/hotkeys.ts'

import { onBeforeUnmount, onMounted } from 'vue'
import { EDIT_STEPS, editKeyAction } from '../logic/hotkeys.ts'

const KEYDOWN = 'keydown'
const KEYUP = 'keyup'
const ENTER = 'Enter'
const SLIDER_TYPE = 'range'
/** What Enter presses instead of finishing the edit. */
const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], [role="combobox"]'
/** An open menu or list, which has its own keys. */
const MENU = '[role="menu"], .v-popper__popper, [role="combobox"][aria-expanded="true"]'
const MODAL = '[aria-modal="true"]'

/** Whether the target is a slider, the one input that takes no text here. */
const isSlider = (target: Element) => target instanceof HTMLInputElement && target.type === SLIDER_TYPE

/** Whether the key goes to a text field. */
function isTyping(target: Element): boolean {
	return target instanceof HTMLInputElement
		? !isSlider(target)
		: target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLTextAreaElement)
}

/** Whether a dialog other than the edit screen is open; what is inert lies behind it. */
function isBehindDialog(screen: Element | null): boolean {
	return [...document.querySelectorAll(MODAL)].some((dialog) => dialog !== screen && dialog.closest('[inert]') === null)
}

/** Whether the focused control uses the key itself. */
function isOwnKey(target: Element, key: string, action: EditKeyAction): boolean {
	return target.closest(MENU) !== null
		|| (key === ENTER && target.closest(PRESSABLE) !== null)
		|| (EDIT_STEPS.has(action) && isSlider(target))
}

/** What a key press is, whatever modifiers it has. */
const actionOf = (event: KeyboardEvent, modified: boolean) => editKeyAction({ key: event.key, code: event.code, ctrlKey: modified && event.ctrlKey, metaKey: modified && event.metaKey, altKey: modified && event.altKey, shiftKey: modified && event.shiftKey, capsLock: false })

/** The keys of the edit screen, on the document as in `hotkeys-flow.ts`, while the calling component is mounted; `released` hears a held key come up (EDIT-004). */
export function useEditKeys(screen: () => Element | null, run: Readonly<Record<EditKeyAction, () => void>>, released: Partial<Readonly<Record<EditKeyAction, () => void>>> = {}): void {
	const listener = (event: KeyboardEvent) => {
		const target = event.target instanceof Element ? event.target : document.body
		const action = actionOf(event, true)
		if (action === null || event.defaultPrevented || event.isComposing || isTyping(target) || isBehindDialog(screen()) || isOwnKey(target, event.key, action)) {
			return
		}
		event.preventDefault()
		if (!event.repeat || EDIT_STEPS.has(action)) {
			run[action]()
		}
	}
	// A modifier pressed meanwhile must not keep the key held.
	const releaser = (event: KeyboardEvent) => {
		const action = actionOf(event, false)
		if (action !== null) {
			released[action]?.()
		}
	}
	onMounted(() => {
		document.addEventListener(KEYDOWN, listener)
		document.addEventListener(KEYUP, releaser)
	})
	onBeforeUnmount(() => {
		document.removeEventListener(KEYDOWN, listener)
		document.removeEventListener(KEYUP, releaser)
	})
}
