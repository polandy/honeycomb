// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RescueFlag } from '../../src/trash/library-rejects-flow.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FoldersScreen from '../../src/components/FoldersScreen.vue'
import { PERMISSION_UPDATE } from '../../src/logic/folder-row.ts'
import { PERMISSION_DELETE } from '../../src/logic/library-rejects.ts'
import { useLibraryRaws } from '../../src/trash/library-raws-flow.ts'
import { COMPLETE, fakeList, NOW, OPEN, row_ } from './folders-screen-fixture.ts'

const DONE = { ...COMPLETE, fileId: 77, path: '/Photos/Trip', permissions: PERMISSION_UPDATE | PERMISSION_DELETE, done: { by: 'alice', at: 1, photos: 3 }, rawRemovable: 2, rawRemovableBytes: 40 * 1024 * 1024 }

afterEach(() => {
	document.body.replaceChildren()
})

function mounted(originalsProtected = false, rows = [OPEN, DONE]) {
	const list = vi.fn(async () => ({ folders: [], truncated: false }))
	const flow = useLibraryRaws({ list, saveFlags: vi.fn(async (_items: readonly RescueFlag[]) => ({ skipped: [] })), keepRaws: vi.fn(async () => ({})) }, { toastError: vi.fn(), startDelete: vi.fn(), refresh: vi.fn(), check: vi.fn() })
	const wrapper = mount(FoldersScreen, { props: { folders: fakeList(rows), roots: ['/Photos'], now: () => NOW, includeSubfolders: true, originalsProtected, raws: flow }, attachTo: document.body })
	return { wrapper, flow, list }
}

function chipOf(wrapper: ReturnType<typeof mounted>['wrapper']) {
	return wrapper.findAll('.filter-bar__chip').find((each) => each.text().startsWith('RAWs to decide'))
}

describe('FoldersScreen RAWs to decide', () => {
	// spec: FOLDERS-007.34, FOLDERS-007.35, DELETE-006.1
	it('offers the chip with its count, lists the done folder with its badge, and opens the row and the card', async () => {
		const { wrapper, flow, list } = mounted()

		expect(chipOf(wrapper)?.text()).toBe('RAWs to decide 1')
		await chipOf(wrapper)!.trigger('click')
		expect(row_(wrapper, 'Trip').text()).toContain('RAW 2 · 40 MB')
		expect(wrapper.find('.raws-line__text').text()).toBe('2 RAWs · 40 MB in 1 folder')
		await row_(wrapper, 'Trip').find('.folder-row__raws').trigger('click')
		await flushPromises()
		expect(list).toHaveBeenCalledWith('/Photos', '', true)
		expect(flow.opened.value).toMatchObject({ scope: 'folder', folder: { path: '/Photos/Trip', name: 'Trip' } })
		flow.close()
		await wrapper.findAll('button').find((each) => each.text() === 'Remove RAWs…')!.trigger('click')
		await flushPromises()
		expect(flow.opened.value).toMatchObject({ scope: 'level', folder: null, level: { path: '/Photos', name: 'Photos' } })
	})

	// spec: FOLDERS-007.34, DELETE-006.3
	it('hides the chip while the originals are protected or no folder has RAWs to decide', () => {
		expect(chipOf(mounted(true).wrapper)).toBeUndefined()
		expect(chipOf(mounted(false, [OPEN]).wrapper)).toBeUndefined()
	})
})
