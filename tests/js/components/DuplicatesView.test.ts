// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { DuplicateGroup, DuplicateRun } from '../../../src/logic/duplicates.ts'

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DuplicatesView from '../../../src/components/DuplicatesView.vue'
import { useDuplicatesRun } from '../../../src/duplicates/duplicates-run.ts'
import { copy, file, group, pageOf } from '../duplicates-fixtures.ts'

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
	const api = { groups: vi.fn(async () => pageOf(groups)), run: vi.fn(async () => state), start: vi.fn(async () => running), stop: vi.fn(async () => idle), dismiss: vi.fn(async (_id: string) => {}) }
	const duplicates = useDuplicatesRun(api, () => () => {})
	duplicates.open()
	const wrapper = mount(DuplicatesView, { props: { duplicates, roots, imageUrl: (file: { fileId: number }) => `/preview/${file.fileId}`, previewUrl: (file: { fileId: number }) => `/big/${file.fileId}` } })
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
		const { wrapper, api } = await mountView({ ...idle, done: 0 }, [])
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
	it('offers the near-duplicates as a link to the series in the cull, not as a tab', async () => {
		const { wrapper } = await mountView()
		const link = wrapper.find('a.duplicates__link')

		expect(link.text()).toBe('Near-duplicates and bursts: see the series in the cull')
		expect(link.attributes('href')).toMatch(/\/apps\/honeycomb\/$/)
		expect(wrapper.findAll('[role="tab"]')).toHaveLength(3)
		expect(rows(wrapper)).toHaveLength(4)
		await link.trigger('click')

		expect(wrapper.emitted('back')).toHaveLength(1)
	})

	// spec: DUPLICATES-004.8
	it('says in its intro that copies of one shot are meant and series live in the cull', async () => {
		const { wrapper } = await mountView()

		expect(wrapper.find('.duplicates__intro').text()).toContain('Shots of one scene to choose among are series, in the cull.')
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

	// spec: DUPLICATES-004.9
	it('says the groups are loading until the first page arrives', async () => {
		let release = (): void => {}
		const held = new Promise<void>((resolve) => {
			release = resolve
		})
		const api = { groups: vi.fn(async () => {
			await held
			return pageOf(GROUPS)
		}), run: vi.fn(async () => idle), start: vi.fn(async () => running), stop: vi.fn(async () => idle), dismiss: vi.fn(async (_id: string) => {}) }
		const duplicates = useDuplicatesRun(api, () => () => {})
		duplicates.open()
		const wrapper = mount(DuplicatesView, { props: { duplicates, roots: ['/Photos'], imageUrl: () => '', previewUrl: () => '' } })
		await flushPromises()

		expect(wrapper.text()).toContain('Loading groups…')
		expect(wrapper.text()).not.toContain('Could not load')
		expect(wrapper.findAll('[role="tab"]')).toHaveLength(0)

		release()
		await flushPromises()

		expect(wrapper.text()).not.toContain('Loading groups…')
		expect(rows(wrapper)).toHaveLength(GROUPS.length)
	})

	// spec: DUPLICATES-004.9
	it('shows no loading note once an empty list has loaded', async () => {
		const { wrapper } = await mountView(idle, [])

		expect(wrapper.text()).not.toContain('Loading groups…')
		expect(wrapper.text()).toContain('No copies found')
	})

	// spec: DUPLICATES-004.9
	it('shows the error and not the loading note when the first load failed', async () => {
		const api = { groups: vi.fn(async () => Promise.reject(new Error('down'))), run: vi.fn(async () => idle), start: vi.fn(async () => running), stop: vi.fn(async () => idle), dismiss: vi.fn(async (_id: string) => {}) }
		const duplicates = useDuplicatesRun(api, () => () => {})
		duplicates.open()
		const wrapper = mount(DuplicatesView, { props: { duplicates, roots: ['/Photos'], imageUrl: () => '', previewUrl: () => '' } })
		await flushPromises()

		expect(wrapper.text()).toContain('Could not load the groups')
		expect(wrapper.text()).not.toContain('Loading groups…')
	})

	// spec: DUPLICATES-004.9
	it('labels the button Scan again for a run that has hashed photos, whatever the groups', async () => {
		const { wrapper } = await mountView(idle, [])

		expect(wrapper.findAll('button').some((each) => each.text() === 'Scan again')).toBe(true)
		expect(wrapper.findAll('button').some((each) => each.text() === 'Scan library')).toBe(false)
	})

	// spec: DUPLICATES-004.9
	it('labels the button Scan library for a run that has hashed nothing', async () => {
		const { wrapper } = await mountView({ ...idle, done: 0, total: 0 })

		expect(wrapper.findAll('button').some((each) => each.text() === 'Scan library')).toBe(true)
		expect(wrapper.findAll('button').some((each) => each.text() === 'Scan again')).toBe(false)
	})

	it('goes back to the cull', async () => {
		const { wrapper } = await mountView()

		await wrapper.findAll('button').find((each) => each.text() === 'Back to the cull')!.trigger('click')

		expect(wrapper.emitted('back')).toHaveLength(1)
	})

	describe('the group detail', () => {
		const PAIR = group('p', {
			rule: 'pair',
			copies: [
				{ ...copy(1, { ...file('IMG_1.jpg'), size: 2_097_152 }), folder: 'Photos/A', width: 6000, height: 4000, rating: 3, flag: 'picked', tags: ['trip', 'sea'] },
				{ ...copy(2, { ...file('IMG_1x.jpg'), size: 524_288 }), folder: 'Backup', width: 1200, height: 800, rating: 0, flag: null, tags: [] },
			],
		})
		const THREE = group('t', { copies: [copy(1, file('a.jpg')), copy(2, file('b.jpg')), copy(3, file('c.jpg'))] })

		async function open(groups: DuplicateGroup[] = [PAIR]) {
			const mounted = await mountView(idle, groups)
			await mounted.wrapper.find('[data-duplicate-open]').trigger('click')
			return mounted
		}
		const copies = (wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) => wrapper.findAll('[data-duplicate-copy]')
		const press = async (root: ReturnType<typeof copies>[number] | Awaited<ReturnType<typeof mountView>>['wrapper'], label: string) => {
			await root.findAll('button').find((each) => each.text() === label)!.trigger('click')
		}

		// spec: DUPLICATES-005.1, DUPLICATES-005.2
		it('opens a group from its row and shows each copy with its facts and its verdict', async () => {
			const { wrapper } = await open()
			const [first, second] = copies(wrapper)

			expect(wrapper.find('[data-duplicate-detail]').exists()).toBe(true)
			expect(copies(wrapper)).toHaveLength(2)
			expect(first!.text()).toContain('IMG_1.jpg')
			expect(first!.text()).toContain('Photos/A')
			expect(first!.text()).toContain('6000 × 4000')
			expect(first!.text()).toContain('2 MB')
			expect(first!.text()).toContain('trip, sea')
			expect(first!.text()).toContain('Keep')
			expect(first!.text()).toContain('Suggested')
			expect(second!.text()).toContain('Remove')
			expect(wrapper.find('[data-duplicate-detail]').text()).toContain('Keeps IMG_1.jpg: has a RAW')
		})

		// spec: DUPLICATES-005.1
		it('closes the group with its back button', async () => {
			const { wrapper } = await open()

			await press(wrapper.find('[data-duplicate-detail]') as never, 'Duplicates')

			expect(wrapper.find('[data-duplicate-detail]').exists()).toBe(false)
		})

		// spec: DUPLICATES-005.4
		it('swaps the keeper with Keep this one instead and shows what is saved', async () => {
			const { wrapper } = await open()

			await press(copies(wrapper)[1]!, 'Keep this one instead')

			expect(copies(wrapper)[1]!.text()).toContain('Keep')
			expect(copies(wrapper)[0]!.text()).toContain('Remove')
			expect(wrapper.find('[data-duplicate-detail]').text()).toContain('saves 2 MB')
			expect(wrapper.find('[data-duplicate-detail]').text()).toContain('Nothing is removed without your confirmation.')
		})

		// spec: DUPLICATES-005.3
		it('keeps a second copy and removes it again, but never the last kept copy', async () => {
			const { wrapper } = await open([THREE])

			await press(copies(wrapper)[2]!, 'Keep this one too')
			expect(copies(wrapper).map((each) => each.attributes('data-verdict'))).toEqual(['keep', 'remove', 'keep'])
			await press(copies(wrapper)[0]!, 'Remove this copy')

			expect(copies(wrapper).map((each) => each.attributes('data-verdict'))).toEqual(['remove', 'remove', 'keep'])
			expect(copies(wrapper)[2]!.findAll('button').find((each) => each.text() === 'Remove this copy')).toBeUndefined()
		})

		// spec: DUPLICATES-005.3
		it('lets the user choose the keeper of a group that needs a decision', async () => {
			const { wrapper } = await open([GROUPS[2]!])

			expect(copies(wrapper).map((each) => each.attributes('data-verdict'))).toEqual(['undecided', 'undecided'])
			await press(copies(wrapper)[1]!, 'Keep this one')

			expect(copies(wrapper).map((each) => each.attributes('data-verdict'))).toEqual(['remove', 'keep'])
		})

		// spec: DUPLICATES-005.5
		it('keeps every copy with Keep all', async () => {
			const { wrapper } = await open([THREE])

			await press(wrapper.find('[data-duplicate-detail]') as never, 'Keep all')

			expect(copies(wrapper).map((each) => each.attributes('data-verdict'))).toEqual(['keep', 'keep', 'keep'])
			expect(wrapper.find('[data-duplicate-detail]').text()).not.toContain('saves')
		})

		// spec: DUPLICATES-005.6
		it('dismisses the group with Not duplicates and closes it', async () => {
			const { wrapper, api } = await open([PAIR, THREE])

			await press(wrapper.find('[data-duplicate-detail]') as never, 'Not duplicates')
			await flushPromises()

			expect(api.dismiss).toHaveBeenCalledWith('p')
			expect(wrapper.find('[data-duplicate-detail]').exists()).toBe(false)
			expect(rows(wrapper).map((each) => each.attributes('data-duplicate-group'))).toEqual(['t'])
		})

		// spec: DUPLICATES-005.6
		it('says so and keeps the group when the dismissal fails', async () => {
			const { wrapper, api } = await open()
			api.dismiss.mockRejectedValue(new Error('down'))

			await press(wrapper.find('[data-duplicate-detail]') as never, 'Not duplicates')
			await flushPromises()

			expect(wrapper.text()).toContain('Could not mark the group as not duplicates. Try again.')
			expect(wrapper.find('[data-duplicate-detail]').exists()).toBe(true)
		})

		// spec: DUPLICATES-005.6
		it('turns Not duplicates busy at once and sends one request for two presses', async () => {
			const { wrapper, api } = await open()
			let answer = () => {}
			api.dismiss.mockImplementation(() => new Promise<void>((resolve) => {
				answer = resolve
			}))
			const button = () => wrapper.find('[data-duplicate-detail]').findAll('button').find((each) => each.text() === 'Not duplicates' || each.text() === 'Marking…')!

			await button().trigger('click')
			await button().trigger('click')

			expect(api.dismiss).toHaveBeenCalledTimes(1)
			expect(button().text()).toBe('Marking…')
			expect(button().attributes('aria-busy')).toBe('true')
			answer()
			await flushPromises()
			expect(wrapper.find('[data-duplicate-detail]').exists()).toBe(false)
		})

		// spec: DUPLICATES-005.6
		it('makes Not duplicates pressable again after a failure', async () => {
			const { wrapper, api } = await open()
			api.dismiss.mockRejectedValue(new Error('down'))

			await press(wrapper.find('[data-duplicate-detail]') as never, 'Not duplicates')
			await flushPromises()

			const button = wrapper.find('[data-duplicate-detail]').findAll('button').find((each) => each.text() === 'Not duplicates')!
			expect(button.attributes('aria-busy')).toBeUndefined()
			expect(wrapper.text()).toContain('Could not mark the group as not duplicates. Try again.')
		})

		// spec: DUPLICATES-005.8
		it('stacks every copy as a row with a screen-reader name and no pager', async () => {
			const { wrapper } = await open([THREE])

			expect(wrapper.find('[data-duplicate-next]').exists()).toBe(false)
			expect(wrapper.find('[data-duplicate-pos]').exists()).toBe(false)
			expect(copies(wrapper).map((each) => each.attributes('aria-label'))).toEqual([
				'Copy 1 of 3: Photos/a.jpg, Keep',
				'Copy 2 of 3: Photos/b.jpg, Remove',
				'Copy 3 of 3: Photos/c.jpg, Remove',
			])
			expect(copies(wrapper)[0]!.find('[data-copy-why]').text()).toContain('is the oldest')
			expect(copies(wrapper)[1]!.find('[data-copy-why]').exists()).toBe(false)
		})

		// spec: DUPLICATES-005.8
		it('gives the last kept copy no Remove and a changed verdict its new name', async () => {
			const { wrapper } = await open([PAIR])

			expect(copies(wrapper)[1]!.text()).not.toContain('Remove this copy')
			await press(copies(wrapper)[1]! as never, 'Keep this one instead')

			expect(copies(wrapper)[1]!.attributes('aria-label')).toMatch(/, Keep$/)
			expect(copies(wrapper)[0]!.attributes('aria-label')).toMatch(/, Remove$/)
			expect(copies(wrapper)[1]!.text()).not.toContain('Remove this copy')
		})
	})
})
