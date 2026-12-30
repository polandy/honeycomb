// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoupeMoreMenu from '../../../src/components/LoupeMoreMenu.vue'
import LoupeTitleRow from '../../../src/components/LoupeTitleRow.vue'

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

/** The row at a phone's width when `phone`, its save state slot reporting whether it shows the word. */
function mountRow(phone: boolean, props: Record<string, unknown> = {}) {
	vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	return mount(LoupeTitleRow, {
		props: { name: 'IMG_7', index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, flags: { rejected: 22, picked: 98, allDecided: true }, ...props },
		slots: { saveState: '<template #saveState="{ word }"><span class="probe">{{ word }}</span></template>' },
	})
}

describe('LoupeTitleRow: the status line of a phone', () => {
	// spec: LOUPE-001.40
	it('says "All decided" on line 2 once every photo is flagged, and the save state shows its word', () => {
		const wrapper = mountRow(true)

		expect(wrapper.find('.loupe-title-row__status .loupe-title-row__decided').text()).toBe('All decided')
		expect(wrapper.find('.loupe-title-row__status').attributes('data-fit')).toBe('words')
		expect(wrapper.find('.probe').text()).toBe('true')
	})

	// spec: LOUPE-001.40
	it('says nothing of it while a photo is undecided', () => {
		expect(mountRow(true, { flags: { rejected: 22, picked: 97, allDecided: false } }).find('.loupe-title-row__decided').exists()).toBe(false)
	})

	// spec: LOUPE-001.35
	it('leaves the row above 520 px as it was: no "All decided", no fit, the save state without its word', () => {
		const wrapper = mountRow(false)

		expect(wrapper.find('.loupe-title-row__decided').exists()).toBe(false)
		expect(wrapper.find('.loupe-title-row__status').attributes('data-fit')).toBeUndefined()
		expect(wrapper.find('.probe').text()).toBe('false')
	})
})

describe('LoupeTitleRow: Show in folder over the search results', () => {
	const inRow = (wrapper: ReturnType<typeof mountRow>) => wrapper.findAll('button').filter((each) => each.text() === 'Show in folder').length

	// spec: LOUPE-001.51
	it('is in the More menu on a phone and hands its press on, else a button of the row', () => {
		const results = { query: 'dolo', running: false }
		const phone = mountRow(true, { results })
		const wide = mountRow(false, { results })

		expect([inRow(phone), phone.findComponent(LoupeMoreMenu).props('showInFolder')]).toEqual([0, true])
		expect([inRow(wide), wide.findComponent(LoupeMoreMenu).props('showInFolder')]).toEqual([1, false])
		phone.findComponent(LoupeMoreMenu).vm.$emit('showInFolder')
		expect(phone.emitted('showInFolder')).toHaveLength(1)
		expect(mountRow(true).findComponent(LoupeMoreMenu).props('showInFolder')).toBe(false)
	})
})

describe('LoupeTitleRow: the mode label', () => {
	const mode = { view: 'cull', progress: { decided: 7, total: 10 }, switchable: true }

	// spec: BROWSE-002.18
	it('stands after Close at every width, never on the status line', () => {
		for (const phone of [true, false]) {
			const wrapper = mountRow(phone, { mode })

			expect(wrapper.findAll('.mode-label')).toHaveLength(1)
			expect(wrapper.find('header > :nth-child(2)').classes()).toContain('mode-label')
			expect(wrapper.find('.mode-label').text()).toBe('Cull · 7/10')
		}
	})
})

describe('LoupeTitleRow: the flags above 520 px', () => {
	afterEach(() => vi.restoreAllMocks())

	/** Every control at the top, except the row's last one when the row takes a second line. */
	function stubLines(second: boolean) {
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(34)
		vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function(this: HTMLElement) {
			return second && this.nextElementSibling === null ? 40 : 0
		})
	}

	// spec: LOUPE-001.40
	it('turns them into icons once the row would take a second line, keeping their words for a screen reader', () => {
		stubLines(true)
		const wrapper = mountRow(false)

		expect(wrapper.find('header').attributes('data-fit')).toBe('icons')
		expect(wrapper.find('.loupe-title-row__words').text()).toBe('22 rejected · 98 picked')
		expect(wrapper.findAll('.loupe-title-row__flag').map((flag) => [flag.attributes('data-count'), flag.attributes('aria-hidden')])).toEqual([['22', 'true'], ['98', 'true']])
	})

	// spec: LOUPE-001.40
	it('keeps the words while the row is one line, and fits again when the window resizes', () => {
		stubLines(false)
		const wrapper = mountRow(false)
		expect(wrapper.find('header').attributes('data-fit')).toBeUndefined()

		stubLines(true)
		window.dispatchEvent(new Event('resize'))

		expect(wrapper.find('header').attributes('data-fit')).toBe('icons')
	})

	// spec: LOUPE-001.40
	it('fits again when its content changes', async () => {
		stubLines(false)
		const wrapper = mountRow(false)

		stubLines(true)
		await wrapper.setProps({ flags: { rejected: 1234, picked: 98 } })
		await flushPromises()

		expect(wrapper.find('header').attributes('data-fit')).toBe('icons')
	})

	// spec: LOUPE-001.40
	it('fits again when only the row narrows, as beside an opening panel', () => {
		const observed = new Map<Element, ResizeObserverCallback>()
		vi.stubGlobal('ResizeObserver', class {
			constructor(private readonly callback: ResizeObserverCallback) {}
			observe(element: Element) {
				observed.set(element, this.callback)
			}

			unobserve() {}
			disconnect() {}
		})
		stubLines(false)
		const wrapper = mountRow(false)
		const header = wrapper.find('header').element

		stubLines(true)
		observed.get(header)!([{ contentRect: { width: 600 } } as ResizeObserverEntry], {} as ResizeObserver)

		expect(wrapper.find('header').attributes('data-fit')).toBe('icons')
	})

	// spec: LOUPE-001.40
	it('leaves a phone to its status line', () => {
		stubLines(true)

		expect(mountRow(true).find('header').attributes('data-fit')).toBeUndefined()
	})
})

describe('LoupeTitleRow on an empty view', () => {
	const context = { segments: [{ label: 'Library', to: { kind: 'folder', path: '/Library' } }, { label: 'Alps', to: { kind: 'folder', path: '/Library/Alps' } }, { label: 'Rejected', to: { kind: 'grid' } }], state: null }

	// spec: LOUPE-002.31
	it('names the folder on a phone, where the name opens the path', () => {
		const wrapper = mountRow(true, { name: '', count: 0, context })

		expect(wrapper.find('.loupe-title-row__name-button').text()).toBe('Alps')
	})

	// spec: LOUPE-002.31
	it('shows the path without a leading dot where the row has room', () => {
		const wrapper = mountRow(false, { name: '', count: 0, context })

		expect(wrapper.find('.loupe-title-row__name').exists()).toBe(false)
		expect(wrapper.find('.loupe-title-row__dot').exists()).toBe(false)
	})
})
