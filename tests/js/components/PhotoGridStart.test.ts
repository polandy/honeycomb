// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import PhotoGrid from '../../../src/components/PhotoGrid.vue'
import { NO_SELECTION } from '../../../src/logic/selection.ts'
import { picturesIn } from './mount-grid.ts'

const START_HEIGHT = 200

enableAutoUnmount(afterEach)

/** The grid with a start slot above its photos, and the size observers per element, which the test drives. */
function mountWithStart(props: Record<string, unknown> = {}) {
	const observers = new Map<Element, (width: number, height: number) => void>()
	const wrapper = mount(PhotoGrid, {
		props: {
			pictures: picturesIn({ '/P': 100 }),
			groupByFolder: false,
			tileSize: 100,
			observeSize: (element: Element, onSize: (width: number, height: number) => void) => {
				observers.set(element, onSize)
				return () => undefined
			},
			loadImage: () => new Promise<void>(() => undefined),
			...props,
		},
		slots: { start: '<p class="above">Folders (2)</p><button class="folder">Day 1</button>' },
		attachTo: document.body,
	})
	/** Sizes the scroller and then the start slot, which the browser may tell apart. */
	const resize = async (width: number, height: number, apart = false) => {
		observers.get(wrapper.find('[role="grid"]').element)!(width, height)
		if (apart) {
			await flushPromises()
		}
		observers.get(wrapper.find('.photo-grid__start').element)!(width, START_HEIGHT)
		await wrapper.vm.$nextTick()
		await wrapper.vm.$nextTick()
	}
	return { wrapper, resize }
}

describe('PhotoGrid start slot and place', () => {
	// spec: SEARCH-003.1
	it('scrolls the start slot as one list with the photos below it', async () => {
		const { wrapper, resize } = mountWithStart()
		await resize(432, 600)

		expect(wrapper.find('.photo-grid__spacer .photo-grid__start .above').text()).toBe('Folders (2)')
		const first = wrapper.findAll('[role="row"]')[0]!
		expect(first.attributes('style')).toContain(`top: ${START_HEIGHT + 8}px`)
	})

	// spec: SEARCH-003.9, BROWSE-006.6
	it.each([false, true])('tells its place below the start slot and takes it back when it shows again, its sizes told apart: %s', async (apart) => {
		const first = mountWithStart()
		await first.resize(432, 600)
		const scroller = first.wrapper.find('[role="grid"]')
		scroller.element.scrollTop = 330
		await scroller.trigger('scroll')
		const kept = first.wrapper.vm.place()

		const second = mountWithStart()
		const restored = second.wrapper.vm.restorePlace(kept)
		await second.resize(432, 600, apart)
		await restored

		expect(second.wrapper.find('[role="grid"]').element.scrollTop).toBe(330)
		expect(second.wrapper.vm.place()).toEqual(kept)
	})

	// spec: SEARCH-003.20
	it('leaves the start slot in view where it is while photos join below it', async () => {
		const pictures = picturesIn({ '/P': 100 })
		const { wrapper, resize } = mountWithStart({ pictures: pictures.slice(20), keepsPlace: true })
		await resize(432, 600)
		const scroller = wrapper.find('[role="grid"]')
		scroller.element.scrollTop = START_HEIGHT / 2
		await scroller.trigger('scroll')

		await wrapper.setProps({ pictures })
		await wrapper.vm.$nextTick()

		expect(scroller.element.scrollTop).toBe(START_HEIGHT / 2)
	})

	it.each([['join', 2, 0], ['leave', 0, 1]])('leaves the focus on a folder row when photos %s', async (_name, before, after) => {
		const pictures = picturesIn({ '/P': 100 })
		const { wrapper, resize } = mountWithStart({ pictures: pictures.slice(before), keepsPlace: true, selection: NO_SELECTION, selecting: false })
		await resize(432, 600)
		const folder = wrapper.find('.folder').element as HTMLElement
		folder.focus()

		await wrapper.setProps({ pictures: pictures.slice(after) })
		await wrapper.vm.$nextTick()
		await wrapper.vm.$nextTick()

		expect(document.activeElement).toBe(folder)
	})

	// spec: SEARCH-003.1
	it('sticks no folder header while the start slot is in view, only once it has scrolled away', async () => {
		const { wrapper, resize } = mountWithStart({ pictures: picturesIn({ '/P/A': 20, '/P/B': 20 }), groupByFolder: true })
		await resize(432, 600)
		expect(wrapper.find('.photo-grid__sticky').exists()).toBe(false)

		const scroller = wrapper.find('[role="grid"]')
		scroller.element.scrollTop = START_HEIGHT + 50
		await scroller.trigger('scroll')

		expect(wrapper.find('.photo-grid__sticky').text()).toBe('/P/A')
	})
})
