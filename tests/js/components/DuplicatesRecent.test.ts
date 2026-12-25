// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CleanupRun, RunRestore } from '../../../src/logic/cleanup-runs.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicatesRecent from '../../../src/components/DuplicatesRecent.vue'
import { useRecentCleanups } from '../../../src/duplicates/recent-cleanups.ts'

function run(over: Partial<CleanupRun> = {}): CleanupRun {
	return {
		run: 'abcdefgh12345678',
		at: 1_797_638_400,
		copies: 41,
		files: 45,
		bytes: 612_000_000,
		folders: [{ folderId: 7, path: 'Photos/Handy-Backup 2020/DCIM/Camera', copies: 41 }],
		left: 41,
		restored: 0,
		gone: 0,
		...over,
	}
}

async function mountRecent(runs: CleanupRun[], { originalsProtected = false, restore = async (): Promise<RunRestore> => ({ restored: 41, gone: 0, failed: 0 }), fails = false } = {}) {
	const api = { list: vi.fn(async () => (fails ? Promise.reject(new Error('offline')) : runs)), restore: vi.fn(restore) }
	const recent = useRecentCleanups(api)
	await recent.reload()
	const wrapper = mount(DuplicatesRecent, { props: { recent, originalsProtected } })
	await flushPromises()
	return { wrapper, api }
}

describe('Recent cleanups', () => {
	// spec: DUPLICATES-006.18
	it('lists each run with its copies, folders and space, and Restore while copies are left', async () => {
		const { wrapper } = await mountRecent([run(), run({ run: 'b', folders: [run().folders[0]!, { folderId: 8, path: 'B', copies: 1 }, { folderId: 9, path: 'C', copies: 1 }], left: 0, restored: 43 }), run({ run: 'c', left: 0, gone: 41 })])

		const rows = wrapper.findAll('[data-recent-run]')
		expect(rows[0]!.text()).toMatch(/^41 copies from Photos\/Handy-Backup 2020\/DCIM\/Camera · 583\.6 MB · .+ Restore$/)
		expect(rows[1]!.text()).toContain('41 copies from Photos/Handy-Backup 2020/DCIM/Camera and 2 more folders')
		expect(rows[1]!.find('[data-recent-end]').text()).toBe('Restored')
		expect(rows[2]!.find('[data-recent-end]').text()).toBe('No longer in the trash bin')
		expect(rows.map((row) => row.find('[data-recent-restore]').exists())).toEqual([true, false, false])
	})

	// spec: DUPLICATES-006.18
	it('restores a run on Restore and says how many came back', async () => {
		const { wrapper, api } = await mountRecent([run()])

		await wrapper.find('[data-recent-restore]').trigger('click')
		await flushPromises()

		expect(api.restore).toHaveBeenCalledWith('abcdefgh12345678')
		expect(api.list).toHaveBeenCalledTimes(2)
		expect(wrapper.find('[data-recent-result]').text()).toBe('Restored 41 copies from the trash bin.')
	})

	// spec: DUPLICATES-006.19
	it('names a restore that partly failed, and one that failed whole', async () => {
		const partly = await mountRecent([run()], { restore: async () => ({ restored: 1, gone: 1, failed: 0 }) })
		await partly.wrapper.find('[data-recent-restore]').trigger('click')
		await flushPromises()
		expect(partly.wrapper.find('[data-recent-result]').text()).toBe('Restored 1 of 2 copies. 1 is no longer in the trash bin.')

		const failed = await mountRecent([run()], { restore: async () => Promise.reject(new Error('offline')) })
		await failed.wrapper.find('[data-recent-restore]').trigger('click')
		await flushPromises()
		expect(failed.wrapper.find('[data-recent-result]').text()).toBe('Could not restore the copies. Try again.')
	})

	// spec: DUPLICATES-006.18
	it('disables Restore while the admin protects the originals, and shows nothing without a run', async () => {
		const { wrapper } = await mountRecent([run()], { originalsProtected: true })
		expect(wrapper.find('[data-recent-restore]').attributes('aria-disabled')).toBe('true')

		const empty = await mountRecent([])
		expect(empty.wrapper.find('[data-recent-cleanups]').exists()).toBe(false)
	})

	// spec: DUPLICATES-006.18
	it('says a failed listing and lists again on Try again', async () => {
		const { wrapper, api } = await mountRecent([], { fails: true })

		expect(wrapper.text()).toContain('Could not load the recent cleanups.')
		await wrapper.find('[data-recent-retry]').trigger('click')

		expect(api.list).toHaveBeenCalledTimes(2)
	})
})
