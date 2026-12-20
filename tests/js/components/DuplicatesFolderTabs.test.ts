// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { useFolderPairs } from '../../../src/duplicates/folder-pairs-run.ts'
import { copy, file, group, pageOf } from '../duplicates-fixtures.ts'
import { pair } from '../folder-pairs-fixtures.ts'

const PHASES = [{ phase: 'content' as const, done: 1, total: 1 }, { phase: 'rendered' as const, done: 0, total: 0 }, { phase: 'raw' as const, done: 0, total: 0 }]
const GARDASEE = 'Photos/2020/2020-08 Gardasee'
const CAMERA = 'Photos/Handy-Backup 2020/DCIM/Camera'
const inFolder = (folder: string, lead: number, name: string) => ({ ...copy(lead, file(name)), folder })
const GROUPS = [
	group('both', { copies: [inFolder(GARDASEE, 1, 'a.jpg'), inFolder(CAMERA, 2, 'b.jpg')] }),
	group('other', { copies: [inFolder('Photos/Other', 3, 'c.jpg'), inFolder(CAMERA, 4, 'd.jpg')] }),
]

async function mountView(withPairs = true, pairs = [pair('1')]) {
	const api = { groups: vi.fn(async () => pageOf(GROUPS)), run: vi.fn(async () => ({ state: 'idle' as const, done: 4, total: 4, phases: PHASES })), start: vi.fn(), stop: vi.fn(), dismiss: vi.fn() }
	const duplicates = useDuplicatesRun(api as never, () => () => {})
	duplicates.open()
	const folderPairs = useFolderPairs({ pairs: vi.fn(async () => ({ pairs, total: pairs.length })) })
	await folderPairs.open()
	const wrapper = mount(DuplicatesView, { props: { duplicates, roots: ['/Photos'], folderPairs: withPairs ? folderPairs : null, imageUrl: () => '', previewUrl: () => '' } })
	await flushPromises()
	return wrapper
}

const viewTab = (wrapper: Awaited<ReturnType<typeof mountView>>, label: string) => wrapper.findAll('[data-duplicates-view-tabs] [role="tab"]').find((each) => each.text() === label)!

describe('the By folder and By group tabs', () => {
	// spec: DUPLICATES-004.13
	it('opens on By folder with the pairs and no group list, and By group shows the groups', async () => {
		const wrapper = await mountView()

		expect(wrapper.findAll('[data-duplicates-view-tabs] [role="tab"]').map((each) => [each.text(), each.attributes('aria-selected')])).toEqual([['By folder', 'true'], ['By group', 'false']])
		expect(wrapper.findAll('[data-folder-pair]')).toHaveLength(1)
		expect(wrapper.findAll('[data-duplicate-group]')).toHaveLength(0)

		await viewTab(wrapper, 'By group').trigger('click')

		expect(wrapper.findAll('[data-folder-pair]')).toHaveLength(0)
		expect(wrapper.findAll('[data-duplicate-group]')).toHaveLength(2)
		expect(viewTab(wrapper, 'By group').attributes('aria-selected')).toBe('true')
	})

	// spec: DUPLICATES-004.13
	it('shows only the groups as before when the page has no folder pairs', async () => {
		const wrapper = await mountView(false)

		expect(wrapper.find('[data-duplicates-view-tabs]').exists()).toBe(false)
		expect(wrapper.findAll('[data-duplicate-group]')).toHaveLength(2)
	})

	// spec: DUPLICATES-004.13
	it('opens a pair as the groups that have a copy in both its folders and drops the filter with its button', async () => {
		const wrapper = await mountView(true, [pair('1', { a: { ...pair('1').a, path: GARDASEE }, b: { ...pair('1').b, path: CAMERA } })])

		await wrapper.find('[data-folder-pair]').trigger('click')

		expect(viewTab(wrapper, 'By group').attributes('aria-selected')).toBe('true')
		expect(wrapper.findAll('[data-duplicate-group]')).toHaveLength(1)
		expect(wrapper.find('[data-pair-filter]').text()).toContain(GARDASEE)
		expect(wrapper.find('[data-pair-filter]').text()).toContain(CAMERA)
		await wrapper.find('[data-pair-filter-clear]').trigger('click')

		expect(wrapper.findAll('[data-duplicate-group]')).toHaveLength(2)
		expect(wrapper.find('[data-pair-filter]').exists()).toBe(false)
	})

	// spec: DUPLICATES-004.5
	it('names the pair\'s server totals on the tabs, not the groups loaded so far', async () => {
		const open = pair('1', { groups: 600, tiers: { exact: 400, same: 200 }, a: { ...pair('1').a, path: GARDASEE }, b: { ...pair('1').b, path: CAMERA } })
		const wrapper = await mountView(true, [open])

		await wrapper.find('[data-folder-pair]').trigger('click')

		expect(wrapper.findAll('[aria-label="Kind of duplicate"] [role="tab"]').map((each) => each.text())).toEqual(['All 600', 'Exact copies 400', 'Same image 200'])
	})

	// spec: DUPLICATES-004.14
	it('retries the failed pairs from the view', async () => {
		const api = { groups: vi.fn(async () => pageOf([])), run: vi.fn(async () => ({ state: 'idle' as const, done: 0, total: 0, phases: PHASES })), start: vi.fn(), stop: vi.fn(), dismiss: vi.fn() }
		const duplicates = useDuplicatesRun(api as never, () => () => {})
		duplicates.open()
		const list = vi.fn(async () => ({ pairs: [pair('1')], total: 1 }))
		list.mockRejectedValueOnce(new Error('offline'))
		const folderPairs = useFolderPairs({ pairs: list })
		await folderPairs.open()
		const wrapper = mount(DuplicatesView, { props: { duplicates, roots: [], folderPairs, imageUrl: () => '', previewUrl: () => '' } })
		await flushPromises()

		expect(wrapper.find('[data-folder-pairs-failed]').exists()).toBe(true)
		await wrapper.findAll('button').find((each) => each.text() === 'Try again')!.trigger('click')
		await flushPromises()

		expect(wrapper.findAll('[data-folder-pair]')).toHaveLength(1)
	})
})
