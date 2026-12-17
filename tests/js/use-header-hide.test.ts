// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue'
import { useHeaderHide } from '../../src/folders/use-header-hide.ts'

/** A scroller of 3000 px with a 150 px header, in a 800 px box. */
function setup(enabled = true, withHeader = true) {
	const on = ref(enabled)
	let hidden!: Readonly<{ value: boolean }>
	const scroller = shallowRef<HTMLElement | null>(null)
	/** Hands the root element to the composable. */
	const setScroller = (element: unknown) => {
		scroller.value = element as HTMLElement | null
	}
	const Host = defineComponent({
		setup() {
			hidden = useHeaderHide(scroller, on, '.head')
			return () => h('div', { ref: setScroller }, withHeader ? [h('div', { class: 'head' })] : [])
		},
	})
	const wrapper = mount(Host, { attachTo: document.body })
	const element = scroller.value!
	Object.defineProperty(element, 'scrollHeight', { value: 3000 })
	Object.defineProperty(element, 'clientHeight', { value: 800 })
	if (withHeader) {
		Object.defineProperty(element.querySelector('.head'), 'offsetHeight', { value: 150 })
	}
	/** Scrolls to `top` and fires the scroll event. */
	const scrollTo = (top: number) => {
		element.scrollTop = top
		element.dispatchEvent(new Event('scroll'))
	}
	return { wrapper, on, hidden: () => hidden.value, scrollTo }
}

describe('useHeaderHide', () => {
	// spec: FOLDERS-009.31
	it('hides on a scroll down and shows on a scroll up', () => {
		const { hidden, scrollTo } = setup()

		scrollTo(400)
		expect(hidden()).toBe(true)
		scrollTo(399)
		expect(hidden()).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('never hides while it is off, as on a desktop', () => {
		const { hidden, scrollTo } = setup(false)

		scrollTo(400)
		expect(hidden()).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('shows again when it is turned off while hidden', async () => {
		const { hidden, scrollTo, on } = setup()
		scrollTo(400)

		on.value = false
		await nextTick()

		expect(hidden()).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('stops following the scroll once unmounted', () => {
		const { hidden, scrollTo, wrapper } = setup()
		wrapper.unmount()

		scrollTo(400)

		expect(hidden()).toBe(false)
	})

	// spec: FOLDERS-009.31
	it('counts a missing header as no height', () => {
		const { hidden, scrollTo } = setup(true, false)

		scrollTo(1)

		expect(hidden()).toBe(true)
	})

	// spec: FOLDERS-009.31
	it('does nothing without a scroller', () => {
		const host = defineComponent({
			setup() {
				useHeaderHide(shallowRef(null), ref(true), '.head')
				return () => h('div')
			},
		})

		expect(() => mount(host).unmount()).not.toThrow()
	})
})
