// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderMenuEntry } from '../../../src/folders/folder-menu-entry.ts'
import type { FolderRow } from '../../../src/logic/folder-row.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FolderMenu from '../../../src/components/FolderMenu.vue'
import { row } from '../logic/folder-fixtures.ts'

const TRIP = row({ fileId: 1, path: '/Photos/2019/Trip', rejected: 7, permissions: 31 })
const READ_ONLY = row({ fileId: 2, path: '/Photos/Shared', permissions: 1 })
const ROOT = row({ fileId: 3, path: '/Photos', permissions: 31 })

function entry(changes: Partial<FolderMenuEntry> = {}): FolderMenuEntry {
	return { label: 'Check as selection folder…', badge: null, disabledReason: null, run: vi.fn(), ...changes }
}

function mountMenu(folder: FolderRow, options: { organise?: FolderMenuEntry | null, originalsProtected?: boolean } = {}) {
	return mount(FolderMenu, { props: { row: folder, roots: ['/Photos'], ...options }, attachTo: document.body })
}

/** The dialog's entries and separators in their order: an entry by its text, a separator as `—`. */
function entries(): string[] {
	const menu = document.body.querySelector('.folder-menu')!
	return [...menu.querySelectorAll('button, a, [role="separator"]')].map((each) => (each.getAttribute('role') === 'separator' ? '—' : each.querySelector('.button-vue__text')?.textContent?.trim() ?? ''))
}

function menuButton(label: string): HTMLElement {
	return [...document.body.querySelectorAll<HTMLElement>('.folder-menu button')].find((each) => each.querySelector('.button-vue__text')?.textContent?.trim() === label)!
}

afterEach(() => {
	document.body.replaceChildren()
})

describe('FolderMenu: the groups', () => {
	// spec: FOLDERS-007.12
	it('lists Cull, Look and Organise, a separator, then the deletes', async () => {
		mountMenu(TRIP, { organise: entry() })
		await flushPromises()

		expect(entries()).toEqual(['Cull with subfolders', 'Mark done', 'Browse', 'Open in Files', 'Move folder…', 'Check as selection folder…', '—', 'Delete 7 rejected…', 'Delete folder…'])
		expect([...document.body.querySelectorAll('.folder-menu [role="group"]')].map((each) => each.getAttribute('aria-label'))).toEqual(['Cull', 'Look', 'Organise'])
		expect(menuButton('Delete folder…').classList).toContain('folder-menu__danger')
	})

	// spec: FOLDERS-007.12, SELFOLDERS-001.13
	it('shows no selection entry without the module', async () => {
		mountMenu(TRIP)
		await flushPromises()

		expect(entries()).toEqual(['Cull with subfolders', 'Mark done', 'Browse', 'Open in Files', 'Move folder…', '—', 'Delete 7 rejected…', 'Delete folder…'])
	})

	// spec: FOLDERS-007.12
	it('keeps the disabled entries of a read-only folder focusable, with their reason', async () => {
		const wrapper = mountMenu(READ_ONLY, { organise: entry({ disabledReason: 'Read-only folder' }) })
		await flushPromises()

		for (const label of ['Cull with subfolders', 'Move folder…', 'Check as selection folder…']) {
			const button = menuButton(label)
			expect(button.getAttribute('aria-disabled')).toBe('true')
			expect(button.hasAttribute('aria-disabled')).toBe(false)
			expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent?.trim()).toBe('Read-only folder')
			button.click()
		}
		await flushPromises()
		expect(wrapper.emitted('cull')).toBeUndefined()
		expect(wrapper.emitted('moveFolder')).toBeUndefined()
	})

	// spec: SELFOLDERS-001.13
	it('shows the badge and runs the module\'s entry', async () => {
		const organise = entry({ badge: 'Looks like one' })
		const wrapper = mountMenu(TRIP, { organise })
		await flushPromises()

		expect(document.body.querySelector('.folder-menu__badge')?.textContent?.trim()).toBe('Looks like one')
		menuButton('Check as selection folder…').click()
		await flushPromises()
		expect(organise.run).toHaveBeenCalledOnce()
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	// spec: SELFOLDERS-001.13
	it('renders a pending entry as a blank, hidden placeholder with no button and no text', async () => {
		mountMenu(TRIP, { organise: entry({ label: '', pending: true }) })
		await flushPromises()

		const placeholder = document.body.querySelector('.folder-menu-item--pending')
		expect([placeholder?.getAttribute('aria-hidden'), placeholder?.textContent, placeholder?.querySelector('button')]).toEqual(['true', '', null])
	})
})

describe('FolderMenu: Delete folder…', () => {
	// spec: DELETE-007.1
	it('asks for the delete', async () => {
		const wrapper = mountMenu(TRIP)
		await flushPromises()

		menuButton('Delete folder…').click()
		await flushPromises()
		expect(wrapper.emitted('deleteFolder')).toHaveLength(1)
	})

	// spec: DELETE-007.1
	it('is disabled with its reason for a library root', async () => {
		const wrapper = mountMenu(ROOT)
		await flushPromises()

		const button = menuButton('Delete folder…')
		expect(button.getAttribute('aria-disabled')).toBe('true')
		expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent?.trim()).toBe('A library root stays; remove it in the library setup first')
		button.click()
		await flushPromises()
		expect(wrapper.emitted('deleteFolder')).toBeUndefined()
	})

	// spec: DELETE-007.1
	it('is hidden while the originals are protected', async () => {
		mountMenu(TRIP, { originalsProtected: true })
		await flushPromises()

		expect(entries()).not.toContain('Delete folder…')
	})
})
