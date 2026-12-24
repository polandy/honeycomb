import type NcSelect from '@nextcloud/vue/components/NcSelect'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FolderPair } from '../../../src/logic/folder-pairs.ts'

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import DuplicateFolderPairs from '../../../src/components/DuplicateFolderPairs.vue'
import FolderKindBadge from '../../../src/components/FolderKindBadge.vue'
import PathText from '../../../src/components/PathText.vue'
import { pair, side } from '../folder-pairs-fixtures.ts'

const SLIDE = pair('3', { state: 'selection', savedBytes: 500, a: side(3, 'Photos/2015/2015-04 Rom', 'trip', { coverage: 71 }), b: side(4, 'Photos/Diashow Rom 2015', 'slideshow') })
const NEEDS = pair('2', { decide: 3, savedBytes: 900, a: side(1, 'Exports/Web', 'export'), b: side(2, 'Pictures/2023/2023-07 Sommer', 'trip') })
const PAIRS: FolderPair[] = [pair('1', { savedBytes: 100 }), NEEDS, SLIDE]

function mountPairs(over: Record<string, unknown> = {}) {
	return mount(DuplicateFolderPairs, { props: { pairs: PAIRS, loaded: true, failed: false, roots: ['/Photos', '/Pictures'], ...over } })
}

type Wrapper = ReturnType<typeof mountPairs>

/** Picks the option in the select with the data hook. */
async function pick(wrapper: Wrapper, hook: string, value: string, label: string): Promise<void> {
	wrapper.findComponent<typeof NcSelect>(`[${hook}]`).vm.$emit('update:modelValue', { value, label })
	await wrapper.vm.$nextTick()
}

/** Types into the search field. */
async function type(wrapper: Wrapper, text: string): Promise<void> {
	wrapper.findAllComponents(NcTextField).find((each) => each.props('label') === 'Search a folder')!.vm.$emit('update:modelValue', text)
	await wrapper.vm.$nextTick()
}

const PHONE_PX = 390
const TABLET_PX = 1024
const DESKTOP_PX = 1440

/** Makes the window `width` px wide for the path budget. */
function atWidth(width: number): void {
	vi.stubGlobal('matchMedia', (query: string) => ({ matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1]), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
}

beforeEach(() => atWidth(DESKTOP_PX))
afterEach(() => vi.unstubAllGlobals())

const rows = (wrapper: ReturnType<typeof mountPairs>) => wrapper.findAll('[data-folder-pair]')

describe('PathText', () => {
	// spec: DUPLICATES-004.10
	it('shows the whole path within the budget and the cut one beyond it, with the full path in the title and the accessible text', () => {
		const path = 'Photos/Handy-Backup/DCIM/Camera'
		atWidth(TABLET_PX)
		const whole = mount(PathText, { props: { path } })
		atWidth(PHONE_PX)
		const cut = mount(PathText, { props: { path } })

		expect(whole.find('[data-path-shown]').text()).toBe(path)
		expect(cut.find('[data-path-shown]').text()).toBe('Photos/…/DCIM/Camera')
		expect(cut.find('[data-path-shown]').attributes('aria-hidden')).toBe('true')
		expect(cut.find('[data-path-full]').text()).toBe(path)
		expect(whole.find('[data-path-full]').text()).toBe(path)
		expect(cut.attributes('title')).toBe(path)
	})

	// spec: DUPLICATES-004.16
	it('breaks a path after a slash and shows the text it is given', () => {
		const path = 'Photos/Handy-Backup/DCIM/Camera'
		const given = mount(PathText, { props: { path, shown: 'Photos/…/DCIM/…' } })

		expect(given.find('[data-path-shown]').text()).toBe('Photos/…/DCIM/…')
		expect(given.findAll('[data-path-shown] wbr')).toHaveLength(3)
		expect(given.find('[data-path-full]').text()).toBe(path)
	})
})

describe('the pair rows', () => {
	// spec: DUPLICATES-004.16
	it('keeps the segment that tells two shown rows apart', () => {
		atWidth(PHONE_PX)
		const between = (card: string) => side(1, `Photos/Shared-holiday-archive-2023/${card}/Shared-camera-card-backup/170_CAM`, 'backup')
		const wrapper = mountPairs({ pairs: [pair('1', { a: between('64G') }), pair('2', { a: between('128G') })] })

		expect(rows(wrapper).map((row) => row.find('[data-path-shown]').text())).toEqual(['Photos/…/64G/…/170_CAM', 'Photos/…/128G/…/170_CAM'])
	})
})

describe('FolderKindBadge', () => {
	// spec: DUPLICATES-004.13
	it('says the kind as a word with its class and never by colour alone', () => {
		const words = { trip: 'Trip', other: 'Other', import: 'Import', export: 'Export', backup: 'Backup', selection: 'Selection folder', slideshow: 'Slideshow folder' } as const
		for (const [kind, word] of Object.entries(words)) {
			const badge = mount(FolderKindBadge, { props: { kind: kind as keyof typeof words } })
			expect(badge.text()).toBe(word)
			expect(badge.classes()).toContain(`folder-kind--${kind}`)
		}
	})
})

describe('DuplicateFolderPairs', () => {
	// spec: DUPLICATES-004.13
	it('lists a row per pair, largest saving first, each with both paths, both kinds, the coverage and the state', () => {
		const wrapper = mountPairs()
		const list = rows(wrapper)

		expect(list.map((row) => row.attributes('data-folder-pair'))).toEqual(['2', '3', '1'])
		const first = list[2]!
		expect(first.findAll('[data-path-full]').map((each) => each.text())).toEqual(['Photos/2020/2020-08 Gardasee', 'Photos/Handy-Backup 2020/DCIM/Camera'])
		expect(first.findAll('.folder-kind').map((each) => each.text())).toEqual(['Trip', 'Backup'])
		expect(first.text()).toContain('824 copies')
		expect(first.text()).toContain('100 % of this folder are copies')
		expect(first.text()).toContain('No rule yet')
		expect(list[0]!.text()).toContain('Needs a decision (3)')
		expect(list[1]!.text()).toContain('Handled in Selection folders')
	})

	// spec: DUPLICATES-004.13
	it('names a row by both full paths, the copies, the size and the state', () => {
		const wrapper = mountPairs()
		const names = rows(wrapper).map((row) => row.attributes('aria-label'))

		expect(names[2]).toBe('Photos/2020/2020-08 Gardasee and Photos/Handy-Backup 2020/DCIM/Camera, 824 copies, 7.8 kB, no rule yet')
		expect(names[1]).toContain('handled in Selection folders')
		expect(names[0]).toContain('needs a decision (3)')
	})

	// spec: DUPLICATES-004.13
	it('says a group in more folders and opens a pair with its row', async () => {
		const wrapper = mountPairs({ pairs: [pair('1', { moreFolders: 2 })] })

		expect(wrapper.text()).toContain('also in 2 more folders')
		await rows(wrapper)[0]!.trigger('click')

		expect(wrapper.emitted('open')).toEqual([[expect.objectContaining({ id: '1' })]])
	})

	// spec: DUPLICATES-004.11
	it('filters by kind, search and needs a decision', async () => {
		const wrapper = mountPairs()

		await pick(wrapper, 'data-folder-kind', 'slideshow', 'Slideshow folder')
		expect(rows(wrapper).map((row) => row.attributes('data-folder-pair'))).toEqual(['3'])
		await pick(wrapper, 'data-folder-kind', 'all', 'All kinds')
		await type(wrapper, 'SOMMER')
		expect(rows(wrapper).map((row) => row.attributes('data-folder-pair'))).toEqual(['2'])
		await type(wrapper, '')
		wrapper.findAllComponents(NcCheckboxRadioSwitch).find((each) => each.text() === 'Needs a decision')!.vm.$emit('update:modelValue', true)
		await wrapper.vm.$nextTick()
		expect(rows(wrapper).map((row) => row.attributes('data-folder-pair'))).toEqual(['2'])
	})

	// spec: DUPLICATES-004.11
	it('filters by library root and offers the root filter only with more than one root', async () => {
		const wrapper = mountPairs()

		await pick(wrapper, 'data-folder-root', '/Pictures', '/Pictures')
		expect(rows(wrapper).map((row) => row.attributes('data-folder-pair'))).toEqual(['2'])
		expect(mountPairs({ roots: ['/Photos'] }).find('[data-folder-root]').exists()).toBe(false)
	})

	// spec: DUPLICATES-004.11
	it('says no pair matches when the filters leave none, and clears them', async () => {
		const wrapper = mountPairs()

		await type(wrapper, 'nothing like it')

		expect(rows(wrapper)).toHaveLength(0)
		expect(wrapper.text()).toContain('No pair matches.')
		expect(wrapper.find('[data-folders-empty]').exists()).toBe(false)
	})

	// spec: DUPLICATES-004.14
	it('shows a skeleton and no empty state or failure while the first page is on its way', () => {
		const wrapper = mountPairs({ pairs: [], loaded: false })

		expect(wrapper.find('[data-folder-pairs-skeleton]').attributes('aria-busy')).toBe('true')
		expect(wrapper.text()).toContain('Loading folder pairs…')
		expect(wrapper.find('[data-folders-empty]').exists()).toBe(false)
		expect(wrapper.find('[data-folder-pairs-failed]').exists()).toBe(false)
		expect(wrapper.find('[data-folder-list]').exists()).toBe(false)
	})

	// spec: DUPLICATES-004.14
	it('says an empty library with an empty state and no filters', () => {
		const wrapper = mountPairs({ pairs: [] })

		expect(wrapper.find('[data-folders-empty]').text()).toContain('No folders share copies')
		expect(wrapper.findComponent(NcTextField).exists()).toBe(false)
		expect(wrapper.find('[data-folder-pairs-skeleton]').exists()).toBe(false)
	})

	// spec: DUPLICATES-004.14
	it('says a failed load and retries with the button, without a folder choice', async () => {
		const wrapper = mountPairs({ pairs: [], loaded: false, failed: true })

		expect(wrapper.find('[data-folder-pairs-failed]').text()).toContain('Could not load the folder pairs.')
		expect(wrapper.find('[data-folder-pairs-skeleton]').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Choose a folder')
		await wrapper.findAll('button').find((each) => each.text() === 'Try again')!.trigger('click')

		expect(wrapper.emitted('retry')).toHaveLength(1)
	})
})
