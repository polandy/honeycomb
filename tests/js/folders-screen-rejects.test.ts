// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RescueFlag } from '../../src/trash/library-rejects-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FoldersScreen from '../../src/components/FoldersScreen.vue'
import { PERMISSION_UPDATE } from '../../src/logic/folder-row.ts'
import { PERMISSION_DELETE } from '../../src/logic/library-rejects.ts'
import { useLibraryRejects } from '../../src/trash/library-rejects-flow.ts'
import { COMPLETE, fakeList, NOW, OPEN, row_ } from './folders-screen-fixture.ts'

const DELETABLE = { ...COMPLETE, permissions: PERMISSION_UPDATE | PERMISSION_DELETE }

afterEach(() => {
	document.body.replaceChildren()
})

function mounted(originalsProtected = false) {
	const list = vi.fn(async () => ({ folders: [], truncated: false }))
	const flow = useLibraryRejects({ list, trash: vi.fn(async () => []), restore: vi.fn(async () => []), saveFlags: vi.fn(async (_items: readonly RescueFlag[]) => ({ skipped: [] })) }, { toast: vi.fn(), toastError: vi.fn(), refresh: vi.fn(async () => {}), permanentDelete: () => true })
	const wrapper = mount(FoldersScreen, { props: { folders: fakeList([OPEN, DELETABLE]), roots: ['/Photos'], now: () => NOW, includeSubfolders: true, originalsProtected, rejects: flow }, attachTo: document.body })
	return { wrapper, flow, list }
}

describe('FoldersScreen delete rejected', () => {
	// spec: DELETE-005.1
	it('names the rejects of the level on the card and opens the flow for the level', async () => {
		const { wrapper, flow, list } = mounted()

		expect(wrapper.find('.rejects-line__text').text()).toBe('27 rejected photos · about 135 MB in 2 folders')
		await wrapper.findAll('button').find((each) => each.text() === 'Delete rejected…')!.trigger('click')
		await flushPromises()

		expect(list).toHaveBeenCalledWith('/Photos', '', true)
		expect(flow.opened.value).toEqual({ scope: 'level', folder: null, level: { path: '/Photos', name: 'Photos' }, roots: ['/Photos'] })
		expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Delete rejected photos')
	})

	// spec: DELETE-005.2
	it('opens the flow for one folder from its row menu', async () => {
		const { wrapper, flow } = mounted()

		await row_(wrapper, 'Done soon').find('[aria-label="More for Done soon"]').trigger('click')
		await flushPromises()
		const entry = [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((each) => each.textContent!.trim() === 'Delete 20 rejected…')
		entry!.click()
		await flushPromises()

		expect(flow.opened.value).toMatchObject({ scope: 'folder', folder: { path: '/Photos/Done soon', name: 'Done soon' } })
		expect(flow.scope.value).toBe('folder')
	})

	// spec: DELETE-005.3
	it('shows the lock line instead of the button when the originals are protected', () => {
		const { wrapper } = mounted(true)

		expect(wrapper.text()).toContain('Your admin protects the originals')
		expect(wrapper.findAll('button').some((each) => each.text() === 'Delete rejected…')).toBe(false)
	})
})
