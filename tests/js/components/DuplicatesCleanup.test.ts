// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { CleanupApi } from '../../../src/duplicates/cleanup-job.ts'
import type { DuplicateTrashGroup } from '../../../src/logic/duplicates-cleanup.ts'
import type { DuplicateRun } from '../../../src/logic/duplicates.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesCleanup } from '../../../src/duplicates/cleanup-job.ts'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { copy, group, pageOf, xmpOf, xmpReads } from '../duplicates-fixtures.ts'
import { DialogStub } from './stubs.ts'

const idle: DuplicateRun = { state: 'idle', done: 2, total: 2, phases: [] }
const f = (fileId: number, name: string, role: 'rendered' | 'sidecar' = 'rendered', size = 1_000_000) => ({ fileId, name, size, etag: `e${fileId}`, role })
const GROUP = group('a', { copies: [copy(1, f(1, 'IMG_1.jpg')), copy(2, f(2, 'IMG_1 copy.jpg'), f(3, 'IMG_1 copy.jpg.xmp', 'sidecar', 1000))] })
/** What the files hold; the listing knows none of it. */
const XMP = { 1: xmpOf({ rating: 2 }), 3: xmpOf({ rating: 4 }, ['trip']) }

let wrapper: VueWrapper | null = null

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

async function mountView({ originalsProtected = false, result = 'trashed', empty = [] as { folderId: number, path: string }[], restored = { restored: 1, gone: 0, failed: 0 }, folderFails = null as unknown, xmp = XMP as Record<number, Uint8Array>, unreadable = [] as number[] } = {}) {
	const sent: DuplicateTrashGroup[] = []
	const cleanupApi: CleanupApi = {
		merge: {
			...xmpReads(xmp, unreadable),
			saveSidecars: async (items) => items.map(() => ({ result: 'saved' as const, fileId: 9, etag: 'x', size: 1, mtime: 1 })),
			saveFlags: async () => ({ saved: [], skipped: [] }),
			now: () => ({ epochMs: 0, offsetMinutes: 0 }),
		},
		trash: async (groups) => {
			sent.push(...groups)
			return { groups: groups.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result })))), run: result === 'trashed' ? 'abcdefgh12345678' : null }
		},
		restore: vi.fn(async (_run: string) => restored),
		emptyFolders: async () => empty,
		trashFolder: vi.fn(async (_run: string, _folderId: number) => {
			if (folderFails !== null) {
				throw folderFails
			}
		}),
	}
	const api = { groups: vi.fn(async () => pageOf([GROUP])), run: vi.fn(async () => idle), start: vi.fn(async () => idle), stop: vi.fn(async () => idle), dismiss: vi.fn(async () => {}) }
	const duplicates = useDuplicatesRun(api, () => () => {})
	const cleanup = useDuplicatesCleanup(cleanupApi, () => true, () => {})
	duplicates.open()
	wrapper = mount(DuplicatesView, {
		props: { duplicates, cleanup, originalsProtected, roots: ['/Photos'], imageUrl: () => '/p', previewUrl: () => '/b' },
		global: { stubs: { NcDialog: DialogStub } },
		attachTo: document.body,
	})
	await flushPromises()
	await wrapper.find('[data-duplicate-group] button').trigger('click')
	return { wrapper, sent, cleanupApi, cleanup }
}

const button = (root: VueWrapper, label: string) => root.findAll('button').find((each) => each.text() === label)

describe('the duplicates cleanup on the page', () => {
	// spec: DUPLICATES-006.4
	it('asks first, with the counts, the merge and Cancel in focus, and removes nothing on Cancel', async () => {
		const { wrapper, sent } = await mountView()

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()

		const dialog = wrapper.find('[data-duplicate-confirm]')
		expect(dialog.text()).toContain('Copies removed')
		expect(dialog.text()).toContain('2')
		expect(dialog.find('[data-duplicate-merge]').text()).toBe('Written to the keeper before anything is trashed: rating 4 ★ (highest); tags trip.')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
		await button(wrapper, 'Cancel')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-duplicate-confirm]').exists()).toBe(false)
		expect(sent).toEqual([])
	})

	// spec: DUPLICATES-006.22
	it('waits with the confirm until the metadata of the copies is read', async () => {
		const { wrapper, sent } = await mountView()

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')

		expect(wrapper.find('[data-duplicate-merge]').text()).toBe('Reading the ratings, labels and tags of the copies…')
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		expect(sent).toEqual([])
		expect(wrapper.find('[data-duplicate-confirm]').exists()).toBe(true)
		await flushPromises()
		expect(wrapper.find('[data-duplicate-merge]').text()).toContain('rating 4 ★ (highest)')
	})

	// spec: DUPLICATES-006.23
	it('says that a group it cannot read keeps its copies', async () => {
		const { wrapper, sent } = await mountView({ unreadable: [3] })

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-duplicate-merge]').exists()).toBe(false)
		expect(wrapper.find('[data-duplicate-unread]').text()).toBe('The ratings, labels and tags of 1 group could not be read. A group that still cannot be read when the cleanup reaches it keeps its copies.')
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(sent).toEqual([])
		expect(wrapper.find('[data-cleanup-report]').text()).toContain('1 group skipped: its metadata could not be merged')
	})

	// spec: DUPLICATES-006.5, DUPLICATES-006.10
	it('runs the confirmed cleanup and reports it with Restore all', async () => {
		const { wrapper, sent, cleanupApi } = await mountView()

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(sent).toEqual([{ tier: 'exact', keeper: [{ fileId: 1, etag: 'e1' }], copies: [[{ fileId: 2, etag: 'e2' }, { fileId: 3, etag: 'e3' }]] }])
		expect(wrapper.find('[data-cleanup-report]').text()).toBe('Moved 1 copy to the trash bin. Cleaned 1 group, 1 copy, 977.5 kB')
		await button(wrapper, 'Restore all')!.trigger('click')
		await flushPromises()

		expect(cleanupApi.restore).toHaveBeenCalledWith('abcdefgh12345678')
		expect(wrapper.find('[data-cleanup-report]').text()).toBe('Restored 1 copy from the trash bin.')
	})

	// spec: DUPLICATES-006.7, DUPLICATES-006.10
	it('lists a group skipped because its keeper changed', async () => {
		const { wrapper } = await mountView({ result: 'keeperChanged' })

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-cleanup-report]').text()).toContain('1 group skipped: changed since the scan')
		expect(wrapper.find('[data-cleanup-skipped]').text()).toBe('IMG_1.jpg: changed since the scan')
		expect(button(wrapper, 'Restore all')).toBeUndefined()
		expect(button(wrapper, 'Try again')).toBeUndefined()
	})

	// spec: DUPLICATES-006.10
	it('lists each file of a skipped group that did not move, with its reason', async () => {
		const { wrapper } = await mountView({ result: 'notPermitted' })

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.findAll('[data-cleanup-file]').map((each) => each.text())).toEqual(['IMG_1 copy.jpg: You may not delete this file', 'IMG_1 copy.jpg.xmp: You may not delete this file'])
		expect(button(wrapper, 'Try again')).toBeDefined()
	})

	// spec: DUPLICATES-006.9
	it('says removing is switched off in place of the button while the originals are protected', async () => {
		const { wrapper } = await mountView({ originalsProtected: true })

		expect(wrapper.find('[data-duplicate-remove]').exists()).toBe(false)
		expect(wrapper.find('[data-duplicate-removing-off]').text()).toBe('Removing is switched off by your admin')
	})

	// spec: DUPLICATES-006.4
	it('offers no removal while every copy is kept', async () => {
		const { wrapper } = await mountView()

		await button(wrapper, 'Keep all')!.trigger('click')

		expect(wrapper.find('[data-duplicate-remove]').exists()).toBe(false)
	})

	// spec: DUPLICATES-006.19
	it('names what a restore could not bring back', async () => {
		const { wrapper } = await mountView({ restored: { restored: 38, gone: 2, failed: 1 } })
		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		await button(wrapper, 'Restore all')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-cleanup-report]').text()).toBe('Restored 38 of 41 copies. 2 are no longer in the trash bin. 1 could not be restored, its place is taken or not writable. Try again.')
	})

	// spec: DUPLICATES-006.20, DUPLICATES-006.21
	it('offers an empty source folder after the run, asks with Cancel in focus and moves it only on confirm', async () => {
		const { wrapper, cleanupApi } = await mountView({ empty: [{ folderId: 7, path: 'Photos/Handy-Backup 2020/DCIM/Camera' }] })
		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		await button(wrapper, 'Remove empty folder Camera…')!.trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-cleanup-folder-confirm]').element.closest('[role="dialog"]')?.getAttribute('name')).toBe('Move the empty folder Photos/Handy-Backup 2020/DCIM/Camera to the trash bin?')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
		await button(wrapper, 'Cancel')!.trigger('click')
		await flushPromises()
		expect(cleanupApi.trashFolder).not.toHaveBeenCalled()

		await button(wrapper, 'Remove empty folder Camera…')!.trigger('click')
		await button(wrapper, 'Move folder to trash')!.trigger('click')
		await flushPromises()

		expect(cleanupApi.trashFolder).toHaveBeenCalledWith('abcdefgh12345678', 7)
		expect(wrapper.find('[data-cleanup-folder-outcome]').text()).toBe('Moved the folder Camera to the trash bin.')
		expect(button(wrapper, 'Remove empty folder Camera…')).toBeUndefined()
	})

	// spec: DUPLICATES-006.20
	it('says a folder that got a file meanwhile stays, and offers it no more', async () => {
		const { wrapper } = await mountView({ empty: [{ folderId: 7, path: 'Photos/Camera' }], folderFails: Object.assign(new Error('409'), { response: { data: { error: 'notEmpty' } } }) })
		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		await button(wrapper, 'Remove empty folder Camera…')!.trigger('click')
		await button(wrapper, 'Move folder to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-cleanup-folder-outcome]').text()).toBe('Could not move the folder: it is not empty any more.')
		expect(wrapper.find('[data-cleanup-remove-folder]').exists()).toBe(false)
	})

	// spec: DUPLICATES-006.16
	it('sums the confirmation per source folder and names the kept folder', async () => {
		const { wrapper } = await mountView()

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await flushPromises()

		expect(wrapper.findAll('[data-confirm-from]').map((row) => row.text())).toEqual(['From Photos1 copy, 2 files977.5 kB'])
		expect(wrapper.findAll('[data-confirm-kept]').map((row) => row.text())).toEqual(['Kept in Photos1 photo'])
		expect(wrapper.find('[data-confirm-stay]').exists()).toBe(false)
	})
})
