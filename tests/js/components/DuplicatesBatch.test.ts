// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { CleanupApi } from '../../../src/duplicates/cleanup-job.ts'
import type { DuplicateTrashGroup } from '../../../src/logic/duplicates-cleanup.ts'
import type { DuplicateGroup, DuplicateRun } from '../../../src/logic/duplicates.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesCleanup } from '../../../src/duplicates/cleanup-job.ts'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { copy, group, pageOf } from '../duplicates-fixtures.ts'
import { DialogStub } from './stubs.ts'

const idle: DuplicateRun = { state: 'idle', done: 2, total: 2, phases: [] }
const f = (fileId: number, name: string, size = 1024) => ({ fileId, name, size, etag: `e${fileId}`, role: 'rendered' as const })
/** A clear group of two copies: the keeper `<name>.jpg` and the copy `<name> copy.jpg`. */
const pair = (id: string, base: number, over: Partial<DuplicateGroup> = {}) => group(id, { copies: [copy(base, f(base, `${id}.jpg`)), copy(base + 1, f(base + 1, `${id} copy.jpg`))], ...over })
const GROUPS = [pair('a', 10), pair('b', 20), pair('c', 30, { status: 'check' }), pair('d', 40, { status: 'decide', keeper: null })]

let wrapper: VueWrapper | null = null

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

async function mountView({ originalsProtected = false, groups = GROUPS, result = 'trashed' } = {}) {
	const sent: DuplicateTrashGroup[] = []
	const cleanupApi: CleanupApi = {
		merge: {
			lookupSidecars: async () => [],
			lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })),
			saveSidecars: async (items) => items.map(() => ({ result: 'saved' as const, fileId: 9, etag: 'x', size: 1, mtime: 1 })),
			saveFlags: async () => ({ saved: [], skipped: [] }),
			now: () => ({ epochMs: 0, offsetMinutes: 0 }),
		},
		trash: async (batch) => {
			sent.push(...batch)
			return { groups: batch.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result })))), run: result === 'trashed' ? 'abcdefgh12345678' : null }
		},
		restore: vi.fn(async (_run: string) => ({ restored: 1, gone: 0, failed: 0 })),
		emptyFolders: async () => [],
		trashFolder: async () => {},
	}
	const api = { groups: vi.fn(async () => pageOf(groups)), run: vi.fn(async () => idle), start: vi.fn(async () => idle), stop: vi.fn(async () => idle), dismiss: vi.fn(async () => {}) }
	const duplicates = useDuplicatesRun(api, () => () => {})
	const cleanup = useDuplicatesCleanup(cleanupApi, () => true, () => {})
	duplicates.open()
	wrapper = mount(DuplicatesView, {
		props: { duplicates, cleanup, originalsProtected, roots: ['/Photos'], imageUrl: () => '/p', previewUrl: () => '/b' },
		global: { stubs: { NcDialog: DialogStub } },
		attachTo: document.body,
	})
	await flushPromises()
	return { wrapper, sent }
}

const box = (root: VueWrapper, id: string) => root.find(`[data-duplicate-group="${id}"] input[data-duplicate-select]`)
const button = (root: VueWrapper, label: string) => root.findAll('button').find((each) => each.text() === label)

describe('the batch on the duplicates page', () => {
	// spec: DUPLICATES-007.1
	it('offers a tick only on the groups a batch can take', async () => {
		const { wrapper } = await mountView()

		expect(box(wrapper, 'a').attributes('aria-disabled')).toBeUndefined()
		expect(box(wrapper, 'b').attributes('aria-disabled')).toBeUndefined()
		expect(box(wrapper, 'c').attributes('aria-disabled')).toBe('true')
		expect(box(wrapper, 'd').attributes('aria-disabled')).toBe('true')
		expect(wrapper.find('[data-duplicate-batch]').exists()).toBe(false)
	})

	// spec: DUPLICATES-007.2
	it('selects every suggested group at once and clears them again', async () => {
		const { wrapper } = await mountView()

		await wrapper.find('input[data-duplicate-select-all]').setValue(true)

		expect((box(wrapper, 'a').element as HTMLInputElement).checked).toBe(true)
		expect((box(wrapper, 'c').element as HTMLInputElement).checked).toBe(false)
		expect(wrapper.find('[data-duplicate-batch]').text()).toContain('Keep suggested in 2 groups')

		await wrapper.find('input[data-duplicate-select-all]').setValue(false)

		expect(wrapper.find('[data-duplicate-batch]').exists()).toBe(false)
	})

	// spec: DUPLICATES-007.2
	it('selects only the groups of the tab shown', async () => {
		const groups = [pair('a', 10), pair('b', 20, { tier: 'same' })]
		const { wrapper } = await mountView({ groups })

		await wrapper.findAll('[role="tab"]').find((each) => each.text().startsWith('Same image'))!.trigger('click')
		await wrapper.find('input[data-duplicate-select-all]').setValue(true)

		expect(wrapper.find('[data-duplicate-batch]').text()).toContain('Keep suggested in 1 group')
	})

	// spec: DUPLICATES-007.3
	it('counts the ticked groups, copies, files and space in the bar', async () => {
		const { wrapper } = await mountView()

		await box(wrapper, 'a').setValue(true)

		expect(wrapper.find('[data-duplicate-batch]').text()).toContain('Keep suggested in 1 group')
		expect(wrapper.find('[data-duplicate-batch]').text()).toContain('1 copy (1 file) to the Nextcloud trash bin · saves 1 kB')
		await box(wrapper, 'b').setValue(true)
		expect(wrapper.find('[data-duplicate-batch]').text()).toContain('Keep suggested in 2 groups')
		await box(wrapper, 'a').setValue(false)
		expect(wrapper.find('[data-duplicate-batch]').text()).toContain('Keep suggested in 1 group')
	})

	// spec: DUPLICATES-007.4
	it('asks first with the counts and Cancel in focus, and removes nothing on Cancel', async () => {
		const { wrapper, sent } = await mountView()
		await wrapper.find('input[data-duplicate-select-all]').setValue(true)

		await wrapper.find('[data-duplicate-batch-go]').trigger('click')
		await flushPromises()

		const dialog = wrapper.find('[data-duplicate-confirm]')
		expect(dialog.text()).toContain('Groups')
		expect(dialog.text()).toContain('Nothing to merge')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
		await button(wrapper, 'Cancel')!.trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-duplicate-confirm]').exists()).toBe(false)
		expect(sent).toEqual([])
		expect(wrapper.find('[data-duplicate-batch]').exists()).toBe(true)
	})

	// spec: DUPLICATES-007.5
	it('cleans the ticked groups as one job and clears the selection', async () => {
		const { wrapper, sent } = await mountView()
		await box(wrapper, 'b').setValue(true)
		await box(wrapper, 'a').setValue(true)

		await wrapper.find('[data-duplicate-batch-go]').trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 2 copies to trash')!.trigger('click')
		await flushPromises()

		expect(sent.map((each) => [each.keeper[0]!.fileId, each.copies[0]![0]!.fileId])).toEqual([[10, 11], [20, 21]])
		expect(wrapper.find('[data-cleanup-report]').text()).toContain('Cleaned 2 groups, 2 copies')
		expect(wrapper.find('[data-duplicate-batch]').exists()).toBe(false)
	})

	// spec: DUPLICATES-007.3
	it('honours a keeper changed in the group detail', async () => {
		const { wrapper, sent } = await mountView()
		await wrapper.find('[data-duplicate-group="a"] [data-duplicate-open]').trigger('click')
		await button(wrapper, 'Keep all')!.trigger('click')

		expect(box(wrapper, 'a').attributes('aria-disabled')).toBe('true')
		await box(wrapper, 'b').setValue(true)
		await wrapper.find('[data-duplicate-batch-go]').trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(sent.map((each) => each.keeper[0]!.fileId)).toEqual([20])
	})

	// spec: DUPLICATES-007.6
	it('offers no tick and says removing is off while the originals are protected', async () => {
		const { wrapper } = await mountView({ originalsProtected: true })

		expect(wrapper.find('input[data-duplicate-select]').exists()).toBe(false)
		expect(wrapper.find('input[data-duplicate-select-all]').exists()).toBe(false)
		expect(wrapper.find('[data-duplicate-batch-off]').text()).toBe('Removing is switched off by your admin')
	})

	// spec: DUPLICATES-007.1
	it('offers no select all when no group can be batched', async () => {
		const { wrapper } = await mountView({ groups: [pair('c', 30, { status: 'check' })] })

		expect(wrapper.find('input[data-duplicate-select-all]').attributes('aria-disabled')).toBe('true')
		expect(wrapper.find('input[data-duplicate-select-all]').attributes('data-tip-reason')).toBe('Every group needs your decision first')
	})

	// spec: DUPLICATES-006.27, DUPLICATES-007.1
	it('says no copy is marked Remove when the only copies left stay', async () => {
		const stays = pair('a', 10, { savedBytes: 0 })
		const { wrapper } = await mountView({ groups: [{ ...stays, copies: [stays.copies[0]!, { ...stays.copies[1]!, kept: 'notPermitted' }] }] })
		const all = wrapper.find('input[data-duplicate-select-all]')

		expect([all.attributes('aria-disabled'), all.attributes('data-tip-reason')]).toEqual(['true', 'No copy is marked Remove'])
	})
})
