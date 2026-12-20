// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { ROVING_ITEM, useRovingFocus } from '../../src/shared/roving-focus.ts'

/** A list of three roving items in the document, with the keydown of `roving` on the list. */
function list(roving: ReturnType<typeof useRovingFocus>) {
	const root = document.createElement('ul')
	const items = [0, 1, 2].map(() => {
		const item = document.createElement('li')
		item.setAttribute(ROVING_ITEM, '')
		item.tabIndex = -1
		root.append(item)
		return item
	})
	root.addEventListener('keydown', (event) => roving.onKeydown(event))
	document.body.append(root)
	return { root, items }
}

/** Presses `key` on `target`, bubbling to the list; returns whether the default was prevented. */
function press(target: HTMLElement, key: string): boolean {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
	target.dispatchEvent(event)
	return event.defaultPrevented
}

afterEach(() => document.body.replaceChildren())

describe('useRovingFocus', () => {
	// spec: LOUPE-005.12
	it('moves the focus and the Tab stop to the item the key names', () => {
		const roving = useRovingFocus()
		const { items } = list(roving)
		expect(press(items[0]!, 'ArrowDown')).toBe(true)
		expect(document.activeElement).toBe(items[1])
		expect([0, 1, 2].map((index) => roving.tabindex(index))).toEqual([-1, 0, -1])
		press(items[1]!, 'End')
		expect(document.activeElement).toBe(items[2])
		roving.reset()
		expect(roving.tabindex(0)).toBe(0)
	})

	it('leaves a key that names no move to the browser', () => {
		const roving = useRovingFocus()
		const { items } = list(roving)
		items[1]!.focus()
		expect(press(items[1]!, 'x')).toBe(false)
		expect(document.activeElement).toBe(items[1])
		expect(roving.tabindex(0)).toBe(0)
	})

	it('ignores a key from outside the items', () => {
		const roving = useRovingFocus()
		const { root } = list(roving)
		const other = document.createElement('button')
		root.append(other)
		expect(press(other, 'ArrowDown')).toBe(false)
		expect(roving.tabindex(0)).toBe(0)
	})

	// spec: LOUPE-005.13
	it('takes the Tab stop to an item focused by a click inside it, and names the active item', () => {
		const roving = useRovingFocus()
		const { root, items } = list(roving)
		root.addEventListener('focusin', (event) => roving.onFocusin(event))
		const button = document.createElement('button')
		items[2]!.append(button)
		button.focus()
		expect(roving.active.value).toBe(2)
		expect(roving.tabindex(2)).toBe(0)
		root.dispatchEvent(new FocusEvent('focusin'))
		expect(roving.active.value).toBe(2)
		roving.onFocusin(new FocusEvent('focusin'))
		expect(roving.active.value).toBe(2)
	})

	it('ignores an event that has no list element', () => {
		const roving = useRovingFocus()
		const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true })
		roving.onKeydown(event)
		expect(event.defaultPrevented).toBe(false)
		expect(roving.tabindex(0)).toBe(0)
	})
})
