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
import { copy, group, pageOf } from '../duplicates-fixtures.ts'
import { DialogStub } from './stubs.ts'

const idle: DuplicateRun = { state: 'idle', done: 2, total: 2, phases: [] }
const f = (fileId: number, name: string, role: 'rendered' | 'sidecar' = 'rendered', size = 1_000_000) => ({ fileId, name, size, etag: `e${fileId}`, role })
const GROUP = group('a', { copies: [{ ...copy(1, f(1, 'IMG_1.jpg')), rating: 2 }, { ...copy(2, f(2, 'IMG_1 copy.jpg'), f(3, 'IMG_1 copy.jpg.xmp', 'sidecar', 1000)), rating: 4, tags: ['trip'] }] })

let wrapper: VueWrapper | null = null

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

async function mountView({ originalsProtected = false, result = 'trashed' } = {}) {
	const sent: DuplicateTrashGroup[] = []
	const cleanupApi: CleanupApi = {
		merge: {
			lookupSidecars: async () => [],
			lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items) => items.map(() => ({ result: 'saved' as const, fileId: 9, etag: 'x', size: 1, mtime: 1 })),
			saveFlags: async () => ({ saved: [], skipped: [] }),
			now: () => ({ epochMs: 0, offsetMinutes: 0 }),
		},
		trash: async (groups) => {
			sent.push(...groups)
			return groups.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result }))))
		},
		restore: vi.fn(async (pictures: readonly (readonly number[])[]) => pictures.map((ids) => ids.map((fileId) => ({ fileId, result: 'restored' })))),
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

	// spec: DUPLICATES-006.5, DUPLICATES-006.10
	it('runs the confirmed cleanup and reports it with Restore all', async () => {
		const { wrapper, sent, cleanupApi } = await mountView()

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(sent).toEqual([{ tier: 'exact', keeper: [{ fileId: 1, etag: 'e1' }], copies: [[{ fileId: 2, etag: 'e2' }, { fileId: 3, etag: 'e3' }]] }])
		expect(wrapper.find('[data-cleanup-report]').text()).toBe('Moved 1 copy to the trash bin. Cleaned 1 group, 1 copy, 977.5 kB')
		await button(wrapper, 'Restore all')!.trigger('click')
		await flushPromises()

		expect(cleanupApi.restore).toHaveBeenCalledWith([[2, 3]])
		expect(wrapper.find('[data-cleanup-report]').text()).toBe('Restored 1 copy from the trash bin.')
	})

	// spec: DUPLICATES-006.7, DUPLICATES-006.10
	it('lists a group skipped because its keeper changed', async () => {
		const { wrapper } = await mountView({ result: 'keeperChanged' })

		await button(wrapper, 'Move 1 copy to trash…')!.trigger('click')
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-cleanup-report]').text()).toContain('1 group skipped: changed since the scan')
		expect(wrapper.find('[data-cleanup-skipped]').text()).toBe('IMG_1.jpg: changed since the scan')
		expect(button(wrapper, 'Restore all')).toBeUndefined()
		expect(button(wrapper, 'Try again')).toBeUndefined()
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
})
