// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DuplicateGroup, DuplicateRun } from '../../../src/logic/duplicates.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { copy, file, group } from '../duplicates-fixtures.ts'

const PHASES = [{ phase: 'content' as const, done: 12_480, total: 20_000 }, { phase: 'rendered' as const, done: 0, total: 28_200 }, { phase: 'raw' as const, done: 0, total: 0 }]
const running: DuplicateRun = { state: 'running', done: 12_480, total: 48_200, phases: PHASES }
const idle: DuplicateRun = { state: 'idle', done: 48_200, total: 48_200, phases: PHASES }
const GROUPS = [
	group('a', { tier: 'same', savedBytes: 19_300_000, rule: 'pair', copies: [copy(1, file('IMG_2041.nef', 'raw'), file('IMG_2041.jpg')), copy(2, file('IMG_2041x.jpg'))] }),
	group('b', { tier: 'exact', savedBytes: 200 }),
	group('c', { tier: 'same', savedBytes: null, keeper: null, rule: null, status: 'decide', reason: 'no-rule' }),
	group('d', { tier: 'exact', savedBytes: 100, status: 'check', reason: 'no-capture-time' }),
]

async function mountView(state: DuplicateRun = idle, groups: DuplicateGroup[] = GROUPS, roots: string[] = ['/Photos']) {
	const api = { groups: vi.fn(async () => groups), run: vi.fn(async () => state), start: vi.fn(async () => running), stop: vi.fn(async () => idle) }
	const duplicates = useDuplicatesRun(api, () => () => {})
	duplicates.open()
	const wrapper = mount(DuplicatesView, { props: { duplicates, roots, imageUrl: (file: { fileId: number }) => `/preview/${file.fileId}` } })
	await flushPromises()
	return { wrapper, api, duplicates }
}

const rows = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) => wrapper.findAll('[data-duplicate-group]')
const tab = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) => wrapper.findAll('[role="tab"]').find((each) => each.text().startsWith(label))!

describe('DuplicatesView', () => {
	// spec: DUPLICATES-004.2
	it('shows a running run as its count, each phase and Stop, and Stop stops it', async () => {
		const { wrapper, api } = await mountView(running)

		expect(wrapper.text()).toContain('Hashing 12,480 of 48,200 photos')
		expect(wrapper.find('[data-run-phases]').text()).toContain('12,480 of 20,000')
		await wrapper.findAll('button').find((each) => each.text() === 'Stop')!.trigger('click')

		expect(api.stop).toHaveBeenCalledTimes(1)
	})

	// spec: DUPLICATES-004.3
	it('offers Scan library while idle and starts the run', async () => {
		const { wrapper, api } = await mountView(idle, [])
		const scan = wrapper.findAll('button').find((each) => each.text() === 'Scan library')!

		await scan.trigger('click')
		await flushPromises()

		expect(api.start).toHaveBeenCalledTimes(1)
		expect(wrapper.text()).toContain('Hashing 12,480 of 48,200 photos')
	})

	it('calls the scan again once groups exist', async () => {
		const { wrapper } = await mountView()

		expect(wrapper.findAll('button').some((each) => each.text() === 'Scan again')).toBe(true)
		expect(wrapper.findAll('button').some((each) => each.text() === 'Scan library')).toBe(false)
	})

	// spec: DUPLICATES-004.3
	it('offers no scan without library roots and says why', async () => {
		const { wrapper } = await mountView(idle, [], [])

		expect(wrapper.findAll('button').some((each) => each.text().startsWith('Scan'))).toBe(false)
		expect(wrapper.text()).toContain('Choose a library root in the settings')
	})

	// spec: DUPLICATES-004.4
	it('shows a group with its thumbnail, tier, copy count, saving and the keeper with its reason', async () => {
		const { wrapper } = await mountView()
		const first = rows(wrapper)[0]!

		expect(first.find('img').attributes('src')).toBe('/preview/1')
		expect(first.text()).toContain('Same image')
		expect(first.text()).toContain('2 copies')
		expect(first.text()).toContain('saves 18.4 MB')
		expect(first.text()).toContain('Keeps IMG_2041.jpg: has a RAW')
	})

	// spec: DUPLICATES-004.4
	it('says Needs a decision and Check this one in place of a keeper', async () => {
		const { wrapper } = await mountView()

		expect(rows(wrapper)[2]!.text()).toContain('Needs a decision')
		expect(rows(wrapper)[3]!.text()).toContain('Check this one')
	})

	// spec: DUPLICATES-004.5
	it('counts the tabs and lists one tier at a time', async () => {
		const { wrapper } = await mountView()

		expect(['All', 'Exact copies', 'Same image'].map((label) => tab(wrapper, label).text())).toEqual(['All 4', 'Exact copies 2', 'Same image 2'])
		await tab(wrapper, 'Same image').trigger('click')

		expect(rows(wrapper)).toHaveLength(2)
		expect(tab(wrapper, 'Same image').attributes('aria-selected')).toBe('true')
	})

	// spec: DUPLICATES-004.5
	it('has a disabled near-duplicates tab that lists nothing and explains', async () => {
		const { wrapper } = await mountView()
		const near = tab(wrapper, 'Near-duplicates and bursts')

		expect(near.attributes('aria-disabled')).toBe('true')
		await near.trigger('click')

		expect(rows(wrapper)).toHaveLength(0)
		expect(wrapper.text()).toContain('These are shots of one scene, not copies')
		expect(wrapper.text()).toContain('Series')
	})

	// spec: DUPLICATES-004.6
	it('sorts by tier and filters the groups that need a decision', async () => {
		const { wrapper } = await mountView()

		await wrapper.find('select').setValue('tier')
		expect(rows(wrapper).map((row) => row.attributes('data-duplicate-group'))).toEqual(['b', 'd', 'a', 'c'])
		await wrapper.find('input[type="checkbox"]').setValue(true)

		expect(rows(wrapper).map((row) => row.attributes('data-duplicate-group'))).toEqual(['d', 'c'])
	})

	it('says so when there are no groups', async () => {
		const { wrapper } = await mountView(idle, [])

		expect(wrapper.text()).toContain('No copies found')
	})

	it('says so when the groups could not be loaded', async () => {
		const { wrapper, api, duplicates } = await mountView()
		api.groups.mockRejectedValueOnce(new Error('down'))
		api.run.mockResolvedValueOnce({ ...idle, done: 1 })

		await duplicates.refresh()
		await flushPromises()

		expect(wrapper.text()).toContain('Could not load')
	})

	it('goes back to the cull', async () => {
		const { wrapper } = await mountView()

		await wrapper.findAll('button').find((each) => each.text() === 'Back to the cull')!.trigger('click')

		expect(wrapper.emitted('back')).toHaveLength(1)
	})
})
