// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Candidate } from '../../../src/selection-folders/selection-folders-api.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useSelectionFolderMenu } from '../../../src/selection-folders/folder-menu.ts'

const SELEKTION: Candidate = { folderId: 11, path: '/Photos/2019/Sardinien/Selektion', name: 'Selektion', photos: 40, kind: 'selection' }
const AUSWAHL: Candidate = { folderId: 12, path: '/Photos/2019/Sardinien/Auswahl', name: 'Auswahl', photos: 8, kind: 'selection' }

function setup(candidates: () => Promise<Candidate[]> = async () => [SELEKTION, AUSWAHL]) {
	const open = vi.fn()
	const read = vi.fn(candidates)
	return { open, read, menu: useSelectionFolderMenu(read, open) }
}

describe('the selection-folders entry of the folder menu', () => {
	// spec: SELFOLDERS-001.13
	it('reads the candidates once, when a menu first opens', async () => {
		const { menu, read } = setup()

		menu.prepare()
		menu.prepare()
		await flushPromises()
		menu.prepare()

		expect(read).toHaveBeenCalledOnce()
	})

	// spec: SELFOLDERS-001.13
	it('offers *Check as selection folder…* with "Looks like one" and opens the page with only that folder', async () => {
		const { menu, open } = setup()
		menu.prepare()
		await flushPromises()

		const entry = menu.entry({ path: SELEKTION.path, photos: 40, rateable: true })!
		expect([entry.label, entry.badge, entry.disabledReason]).toEqual(['Check as selection folder…', 'Looks like one', null])
		entry.run()
		expect(open).toHaveBeenCalledWith({ path: SELEKTION.path, mode: 'only' })
	})

	// spec: SELFOLDERS-001.13
	it('offers *Selection folders inside (2)…* and opens the page filtered to the folder', async () => {
		const { menu, open } = setup()
		menu.prepare()
		await flushPromises()

		const entry = menu.entry({ path: '/Photos/2019/Sardinien', photos: 0, rateable: true })!
		expect([entry.label, entry.badge]).toEqual(['Selection folders inside (2)…', null])
		entry.run()
		expect(open).toHaveBeenCalledWith({ path: '/Photos/2019/Sardinien', mode: 'inside' })
	})

	// spec: SELFOLDERS-001.13
	it('disables the entry of a read-only folder and runs nothing', async () => {
		const { menu, open } = setup()
		menu.prepare()
		await flushPromises()

		const entry = menu.entry({ path: '/Photos/Shared', photos: 3, rateable: false })!
		expect([entry.label, entry.disabledReason]).toEqual(['Check as selection folder…', 'Read-only folder'])
		entry.run()
		expect(open).not.toHaveBeenCalled()
	})

	// spec: SELFOLDERS-001.13
	it('shows no entry for a folder without photos or candidates, also when the candidates cannot be read', async () => {
		const { menu } = setup(async () => Promise.reject(new Error('offline')))
		menu.prepare()
		await flushPromises()

		expect(menu.entry({ path: '/Photos/Empty', photos: 0, rateable: true })).toBeNull()
		expect(menu.entry({ path: '/Photos/Trip', photos: 2, rateable: true })?.label).toBe('Check as selection folder…')
	})

	// spec: SELFOLDERS-001.13
	it('shows a blank pending placeholder until the candidates are read and never changes the label afterwards', async () => {
		const { menu } = setup()
		const folder = { path: SELEKTION.path, photos: 40, rateable: true }
		menu.prepare()

		const before = menu.entry(folder)!
		expect([before.pending, before.label, before.badge]).toEqual([true, '', null])
		before.run()
		await flushPromises()

		const after = menu.entry(folder)!
		expect([after.pending, after.label]).toEqual([undefined, 'Check as selection folder…'])
		expect(menu.entry({ path: '/Photos/Empty', photos: 0, rateable: true })).toBeNull()
	})

	// spec: SELFOLDERS-001.13
	it('shows a folder with candidates inside only as *Selection folders inside (2)…*, never first as *Check as selection folder…*', async () => {
		const { menu } = setup()
		const folder = { path: '/Photos/2019/Sardinien', photos: 5, rateable: true }
		menu.prepare()
		const labels = [menu.entry(folder)!.label]
		await flushPromises()
		labels.push(menu.entry(folder)!.label)

		expect(labels).toEqual(['', 'Selection folders inside (2)…'])
	})
})
