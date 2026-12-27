// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { VueWrapper } from '@vue/test-utils'
import type { CleanupApi } from '../../../src/duplicates/cleanup-job.ts'
import type { DuplicateTrashGroup } from '../../../src/logic/duplicates-cleanup.ts'
import type { DuplicateFile, DuplicateGroup } from '../../../src/logic/duplicates.ts'
import type { FolderPair } from '../../../src/logic/folder-pairs.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesCleanup } from '../../../src/duplicates/cleanup-job.ts'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { useFolderPairs } from '../../../src/duplicates/folder-pairs-run.ts'
import { copy, group, pageOf } from '../duplicates-fixtures.ts'
import { pair } from '../folder-pairs-fixtures.ts'
import { DialogStub } from './stubs.ts'

const PHASES = [{ phase: 'content' as const, done: 1, total: 1 }, { phase: 'rendered' as const, done: 0, total: 0 }, { phase: 'raw' as const, done: 0, total: 0 }]
const TRIP = 'Photos/2020/2020-08 Gardasee'
const BACKUP = 'Photos/Handy-Backup 2020/DCIM/Camera'
const f = (fileId: number, size = 1000): DuplicateFile => ({ fileId, name: `IMG_${fileId}.jpg`, size, etag: `e${fileId}`, role: 'rendered' })
const at = (folder: string, lead: number) => ({ ...copy(lead, f(lead)), folder })
const RULED = pair('p', { state: 'rule', keep: 'a' })
const FOLLOWS = group('follows', { copies: [at(TRIP, 1), at(BACKUP, 2)] })
const DECIDE = group('decide', { status: 'decide', keeper: null, copies: [at(TRIP, 3), at(BACKUP, 4)] })
const THIRD = group('third', { copies: [at('Photos/Export', 5), at(TRIP, 6), at(BACKUP, 7)] })

let wrapper: VueWrapper | null = null

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

async function mountView(first: FolderPair, groups: readonly DuplicateGroup[], originalsProtected = false) {
	const sent: DuplicateTrashGroup[] = []
	const cleanupApi: CleanupApi = {
		merge: { lookupSidecars: async () => [], lookupEmbeddedXmp: async (ids) => ids.map(() => ({ result: 'none' as const })), saveSidecars: async () => [], saveFlags: async () => ({ saved: [], skipped: [] }), now: () => ({ epochMs: 0, offsetMinutes: 0 }) },
		trash: async (batch) => {
			sent.push(...batch)
			return { groups: batch.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result: 'trashed' })))), run: 'abcdefgh12345678' }
		},
		restore: async () => ({ restored: 0, gone: 0, failed: 0 }),
		emptyFolders: async () => [],
		trashFolder: async () => {},
	}
	const duplicates = useDuplicatesRun({ groups: vi.fn(async () => pageOf(groups)), run: vi.fn(async () => ({ state: 'idle' as const, done: 1, total: 1, phases: PHASES })), start: vi.fn(), stop: vi.fn(), dismiss: vi.fn() } as never, () => () => {})
	duplicates.open()
	const folderPairs = useFolderPairs({ pairs: vi.fn(async () => ({ pairs: [first], total: 1 })) })
	await folderPairs.open()
	const cleanup = useDuplicatesCleanup(cleanupApi, () => true, () => {})
	wrapper = mount(DuplicatesView, {
		props: { duplicates, cleanup, folderPairs, originalsProtected, roots: ['/Photos'], imageUrl: () => '', previewUrl: () => '' },
		global: { stubs: { NcDialog: DialogStub } },
		attachTo: document.body,
	})
	await flushPromises()
	await wrapper.find('[data-folder-pair]').trigger('click')
	await flushPromises()
	return { wrapper, sent }
}

const button = (root: VueWrapper, label: string) => root.findAll('button').find((each) => each.text() === label)

describe('Review and move… on a pair', () => {
	// spec: DUPLICATES-007.14
	it('counts the groups that follow the rule and the ones that stay', async () => {
		const { wrapper } = await mountView(RULED, [FOLLOWS, DECIDE, THIRD])

		const bar = wrapper.find('[data-pair-review]')
		expect(bar.text()).toContain('1 group follows the rule')
		expect(bar.text()).toContain('1 copy (1 file) to the Nextcloud trash bin · saves 1 kB · 2 stay')
	})

	// spec: DUPLICATES-007.14, DUPLICATES-006.16
	it('confirms per source folder with Cancel in focus and cleans exactly the following group', async () => {
		const { wrapper, sent } = await mountView(RULED, [FOLLOWS, DECIDE, THIRD])

		await wrapper.find('[data-pair-review-go]').trigger('click')
		await flushPromises()
		expect(wrapper.findAll('[data-confirm-from]').map((row) => row.text())).toEqual([`From ${BACKUP}1 copy, 1 file1 kB`])
		expect(wrapper.findAll('[data-confirm-kept]').map((row) => row.text())).toEqual([`Kept in ${TRIP}1 photo`])
		expect(wrapper.find('[data-confirm-stay]').text()).toBe('2 groups stay for you to decide.')
		expect(document.activeElement?.textContent?.trim()).toBe('Cancel')
		await button(wrapper, 'Cancel')!.trigger('click')
		expect(sent).toEqual([])

		await wrapper.find('[data-pair-review-go]').trigger('click')
		await flushPromises()
		await button(wrapper, 'Move 1 copy to trash')!.trigger('click')
		await flushPromises()

		expect(sent).toEqual([{ tier: 'exact', keeper: [{ fileId: 1, etag: 'e1' }], copies: [[{ fileId: 2, etag: 'e2' }]] }])
	})

	// spec: DUPLICATES-007.14
	it('shows no bar without a rule, under protected originals, or while a group is ticked', async () => {
		expect((await mountView(pair('p'), [FOLLOWS])).wrapper.find('[data-pair-review]').exists()).toBe(false)
		wrapper?.unmount()
		expect((await mountView(RULED, [FOLLOWS], true)).wrapper.find('[data-pair-review]').exists()).toBe(false)
		wrapper?.unmount()

		const { wrapper: ticking } = await mountView(RULED, [FOLLOWS])
		await ticking.find('[data-duplicate-select-all]').setValue(true)

		expect(ticking.find('[data-pair-review]').exists()).toBe(false)
		expect(ticking.find('[data-duplicate-batch]').exists()).toBe(true)
	})
})
