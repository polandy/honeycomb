// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderContentsCount } from '../../../src/folders/folder-delete.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FolderDeleteDialog from '../../../src/components/FolderDeleteDialog.vue'
import { useFolderDelete } from '../../../src/folders/folder-delete-flow.ts'

const COUNTS: FolderContentsCount = { photos: 412, pairs: 206, sidecars: 0, others: 0, subfolders: 0, bytes: 0, picked: 0, shares: 2 }
const TRIP = { fileId: 7, path: '/Photos/Trip', name: 'Trip' }

function setup(count = vi.fn(async () => COUNTS)) {
	const api = { count, trash: vi.fn(async () => ({ status: 200, body: { result: 'trashed' } })), restore: vi.fn(), childId: vi.fn() }
	const flow = useFolderDelete(api, { toast: { show: vi.fn(), showError: vi.fn() }, refresh: vi.fn(async () => {}), openTrashBin: vi.fn() })
	mount(FolderDeleteDialog, { props: { flow }, attachTo: document.body })
	return { api, flow }
}

function button(label: string): HTMLButtonElement {
	return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((each) => each.textContent?.trim() === label)!
}

afterEach(() => {
	document.body.replaceChildren()
})

describe('FolderDeleteDialog', () => {
	// spec: DELETE-007.2, DELETE-007.3
	it('names the folder and its counts, focuses Cancel, and waits for the shares tick', async () => {
		const { api, flow } = setup()
		await flow.ask(TRIP)
		await flushPromises()

		const dialog = document.body.querySelector('[role="dialog"]')!
		expect(dialog.textContent).toContain('Move Trip to trash?')
		expect(dialog.textContent).toContain('412 photos in 206 pairs')
		expect(dialog.textContent).toContain('Shared 2 times; the shares end.')
		expect(dialog.textContent).toContain('Tick the box to end the shares')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
		expect(button('Move folder and 412 photos to trash').getAttribute('aria-disabled')).toBe('true')

		document.body.querySelector<HTMLInputElement>('[role="dialog"] input[type="checkbox"]')!.click()
		await flushPromises()
		expect(button('Move folder and 412 photos to trash').getAttribute('aria-disabled')).toBeNull()
		button('Move folder and 412 photos to trash').click()
		await flushPromises()
		expect(api.trash).toHaveBeenCalledWith(7)
	})

	// spec: DELETE-007.2
	it('says a failed count with Try again', async () => {
		const { flow } = setup(vi.fn<() => Promise<FolderContentsCount>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...COUNTS, shares: 0 }))
		await flow.ask(TRIP)
		await flushPromises()

		expect(document.body.querySelector('[role="dialog"]')!.textContent).toContain('Could not count what is in the folder.')
		button('Try again').click()
		await flushPromises()
		expect(button('Move folder and 412 photos to trash').getAttribute('aria-disabled')).toBeNull()
	})
})
