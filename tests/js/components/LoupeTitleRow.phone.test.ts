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
function mountRow(phone: boolean, props: Record<string, unknown> = {}, attachTo: HTMLElement = document.createElement('div')) {
	vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	return mount(LoupeTitleRow, {
		attachTo,
		props: { name: 'IMG_7', index: 36, count: 120, zoom: null, infoOpen: false, filmstripOpen: true, navigationShown: false, flagButtonsShown: true, flags: { rejected: 22, picked: 98, total: 120, allDecided: true }, ...props },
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
		expect(mountRow(true, { flags: { rejected: 22, picked: 97, total: 120, allDecided: false } }).find('.loupe-title-row__decided').exists()).toBe(false)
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

	/** Every control at the top, except the row's last one until `steps` parts of the row gave way. */
	function stubLines(steps: number) {
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(34)
		vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function(this: HTMLElement) {
			const given = this.parentElement?.getAttribute('data-fit')?.split(' ').length ?? 0
			return given < steps && this.nextElementSibling === null ? 40 : 0
		})
	}

	// spec: LOUPE-001.51
	it('lets one part after the other give way, in a fixed order, until the row is one line', () => {
		const order = ['embedded-word', 'icons', 'save-word', 'edit-words', 'copies', 'series', 'show-in-folder', 'buttons', 'edit-buttons', 'place', 'copies-chip', 'file-kind', 'edit-chips', 'name']
		for (const steps of [0, 1, 3, 14, 15]) {
			stubLines(steps)

			expect(mountRow(false).find('header').attributes('data-fit'), `${steps} steps`).toBe(order.slice(0, steps).join(' ') || undefined)
		}
	})

	// spec: LOUPE-001.28, LOUPE-001.51
	it('shortens the embedded preview note to an icon with its name and a tooltip, before anything else', async () => {
		const note = async (steps: number) => {
			stubLines(steps)
			const wrapper = mountRow(false, { embeddedPreview: true, zoom: 100 })
			await flushPromises()
			const { role, 'aria-label': name, tabindex, 'data-tip': tooltip } = wrapper.find('.loupe-title-row__embedded').attributes()
			return { role, name, tabindex, tooltip }
		}

		expect(await note(0)).toEqual({ role: 'img', name: 'Embedded preview' })
		expect(await note(1)).toEqual({ role: 'img', name: 'Embedded preview', tabindex: '0', tooltip: 'Embedded preview' })
	})

	// spec: LOUPE-001.51
	it('runs over the info panel only where every step is not enough, and starts the steps anew there', async () => {
		const loupe = document.createElement('div')
		loupe.className = 'photo-loupe'
		document.body.append(loupe)
		let beside = 15
		vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(34)
		vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function(this: HTMLElement) {
			const given = this.parentElement?.getAttribute('data-fit')?.split(' ').length ?? 0
			return given < (loupe.hasAttribute('data-row-over-panel') ? 2 : beside) && this.nextElementSibling === null ? 40 : 0
		})
		const wrapper = mountRow(false, {}, loupe)
		const state = () => [loupe.hasAttribute('data-row-over-panel'), wrapper.find('header').attributes('data-fit')?.split(' ').length]
		expect(state()).toEqual([true, 2])
		expect(loupe.style.getPropertyValue('--photo-loupe-row-over')).toBe('34px')

		beside = 14
		loupe.style.setProperty('--photo-loupe-panel', '220px')
		await flushPromises()

		expect(state()).toEqual([false, 14])
		expect(loupe.style.getPropertyValue('--photo-loupe-row-over')).toBe('')
		wrapper.unmount()
		loupe.remove()
	})

	// spec: LOUPE-001.51
	it('takes everything back once the row has room again', () => {
		stubLines(14)
		const wrapper = mountRow(false)

		stubLines(0)
		window.dispatchEvent(new Event('resize'))

		expect(wrapper.find('header').attributes('data-fit')).toBeUndefined()
	})

	// spec: LOUPE-001.51
	it('offers a button in More only once it left the row', async () => {
		const results = { query: 'dolo', running: false }
		const inMenu = async (steps: number) => {
			stubLines(steps)
			const wrapper = mountRow(false, { results })
			await flushPromises()
			const { showInFolder, navigationShown, exportCopy, infoOverlay } = wrapper.findComponent(LoupeMoreMenu).props()
			return [showInFolder, navigationShown, exportCopy, infoOverlay]
		}

		expect(await inMenu(6)).toEqual([false, null, false, false])
		expect(await inMenu(7)).toEqual([true, null, false, false])
		expect(await inMenu(8)).toEqual([true, false, false, false])
		expect(await inMenu(9)).toEqual([true, false, true, true])
	})

	// spec: LOUPE-001.51
	it.each([
		['37 of 1,500', {}, '37'],
		['37 / 1,500 results', { results: { running: false } }, '37'],
		['2,000 photos', { counter: { position: null, total: 2000 } }, '2,000'],
		['1,234 / 2,000', { counter: { position: 1234, total: 2000 } }, '1,234'],
	])('shortens the place "%s" to its first number and keeps its words for a screen reader', (words, props, short) => {
		const count = mountRow(false, { count: 1500, ...props }).find('.loupe-title-row__count')

		expect(count.text()).toBe(words)
		const drawn = count.find('.loupe-title-row__count-short')
		expect([drawn.attributes('data-short'), drawn.attributes('aria-hidden')]).toEqual([short, 'true'])
	})

	// spec: LOUPE-001.40
	it('turns them into icons once the row would take a second line, keeping their words for a screen reader', () => {
		stubLines(2)
		const wrapper = mountRow(false)

		expect(wrapper.find('header').attributes('data-fit')).toBe('embedded-word icons')
		expect(wrapper.find('.loupe-title-row__words').text()).toBe('22 rejected · 98 picked')
		expect(wrapper.findAll('.loupe-title-row__flag').map((flag) => [flag.find('.loupe-title-row__flag-count').attributes('data-count'), flag.attributes('aria-hidden')])).toEqual([['22', 'true'], ['98', 'true']])
	})

	// spec: LOUPE-001.40
	it('keeps the words while the row is one line, and fits again when the window resizes', () => {
		stubLines(0)
		const wrapper = mountRow(false)
		expect(wrapper.find('header').attributes('data-fit')).toBeUndefined()

		stubLines(2)
		window.dispatchEvent(new Event('resize'))

		expect(wrapper.find('header').attributes('data-fit')).toBe('embedded-word icons')
	})

	// spec: LOUPE-001.40
	it('fits again when its content changes', async () => {
		stubLines(0)
		const wrapper = mountRow(false)

		stubLines(2)
		await wrapper.setProps({ flags: { rejected: 1234, picked: 98, total: 1332 } })
		await flushPromises()

		expect(wrapper.find('header').attributes('data-fit')).toBe('embedded-word icons')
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
		stubLines(0)
		const wrapper = mountRow(false)
		const header = wrapper.find('header').element

		stubLines(2)
		observed.get(header)!([{ contentRect: { width: 600 } } as ResizeObserverEntry], {} as ResizeObserver)

		expect(wrapper.find('header').attributes('data-fit')).toBe('embedded-word icons')
	})

	// spec: LOUPE-001.40
	it('leaves a phone to its status line', () => {
		stubLines(1)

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
