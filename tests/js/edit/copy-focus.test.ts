// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { focusKeeper } from '../../../src/edit/copy-focus.ts'

afterEach(() => {
	document.body.replaceChildren()
})

function element<K extends keyof HTMLElementTagNameMap>(tag: K, id: string): HTMLElementTagNameMap[K] {
	return Object.assign(document.createElement(tag), { id })
}

/** A screen with a button, a ⋮ menu and an entry of it; focuses the element and gives the focus back after `between`. */
async function giveBack(focused: string, between: () => void = () => undefined) {
	const screen = element('div', 'screen')
	screen.tabIndex = -1
	const opener = element('div', 'opener')
	opener.dataset.copyOpener = ''
	opener.append(element('button', 'more'))
	screen.append(element('button', 'own'), opener)
	const menu = element('ul', 'menu')
	menu.role = 'menu'
	const item = element('li', 'item')
	item.append(element('button', 'entry'))
	menu.append(item)
	document.body.append(screen, menu, element('button', 'dialog'))
	document.getElementById(focused)?.focus()
	const back = focusKeeper(() => document.getElementById('screen'))
	document.getElementById('dialog')!.focus()
	between()
	back()
	await flushPromises()
	return document.activeElement?.id
}

describe('the focus after the dialog', () => {
	// spec: EDIT-006.7
	it.each([
		['the control that had it', 'own', 'own'],
		['the ⋮ button when a menu entry opened the dialog', 'entry', 'more'],
		['the ⋮ button when nothing had it', 'nothing', 'more'],
	])('goes to %s', async (_what, focused, expected) => {
		expect(await giveBack(focused)).toBe(expected)
	})

	it('goes to the ⋮ button when the control is gone, and to the screen without one', async () => {
		expect(await giveBack('own', () => document.getElementById('own')!.remove())).toBe('more')
		expect(await giveBack('entry', () => document.querySelector('[data-copy-opener]')!.remove())).toBe('screen')
	})
})
