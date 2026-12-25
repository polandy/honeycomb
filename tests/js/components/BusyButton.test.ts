// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import BusyButton from '../../../src/components/BusyButton.vue'

/** A promise the test settles by hand, so no timer decides when the work ends. */
function deferred() {
	let resolve = () => {}
	let reject: (error: Error) => void = () => {}
	const promise = new Promise<void>((done, fail) => {
		resolve = done
		reject = fail
	})
	return { promise, resolve, reject }
}

const mountButton = (props: Record<string, unknown>) => mount(BusyButton, { props: { busyLabel: 'Clearing the cache…', ...props }, slots: { default: 'Clear cache' }, attachTo: document.body })

describe('BusyButton', () => {
	// spec: APP-005.2
	it('turns busy before the first await: a second press in the same task does not start the work again', async () => {
		const work = deferred()
		let calls = 0
		const wrapper = mountButton({ action: () => (calls++, work.promise) })
		const button = wrapper.get('button').element

		button.click()
		button.click()
		expect(calls).toBe(1)
		await nextTick()

		expect(wrapper.text()).toBe('Clearing the cache…')
		expect(wrapper.get('button').attributes()).toMatchObject({ 'aria-busy': 'true', 'aria-disabled': 'true' })
		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(true)
		wrapper.unmount()
	})

	// spec: APP-005.2
	it('stays focusable while busy, so the focus is not dropped', async () => {
		const work = deferred()
		const wrapper = mountButton({ action: () => work.promise })
		const button = wrapper.get('button')
		;(button.element as HTMLButtonElement).focus()

		await button.trigger('click')

		expect(button.attributes('aria-disabled')).toBeUndefined()
		expect(document.activeElement).toBe(button.element)
		wrapper.unmount()
	})

	// spec: APP-005.2
	it('turns idle again once the work answered, and starts it again on the next press', async () => {
		const runs = [deferred(), deferred()]
		let calls = 0
		const wrapper = mountButton({ action: () => runs[calls++]!.promise })

		await wrapper.get('button').trigger('click')
		runs[0]!.resolve()
		await flushPromises()

		expect(wrapper.text()).toBe('Clear cache')
		expect(wrapper.get('button').attributes('aria-busy')).toBeUndefined()
		expect(wrapper.findComponent(NcLoadingIcon).exists()).toBe(false)
		await wrapper.get('button').trigger('click')
		expect(calls).toBe(2)
		wrapper.unmount()
	})

	// spec: APP-005.2
	it('turns idle again after failed work, so the user can try again', async () => {
		const work = deferred()
		let calls = 0
		const wrapper = mountButton({ action: () => (calls++, work.promise) })

		await wrapper.get('button').trigger('click')
		work.reject(new Error('offline'))
		await flushPromises()

		expect(wrapper.text()).toBe('Clear cache')
		await wrapper.get('button').trigger('click')
		expect(calls).toBe(2)
		wrapper.unmount()
	})

	// spec: APP-005.2
	it('shows a busy state the parent owns, and passes a press on only while idle', async () => {
		const wrapper = mountButton({ busy: true })

		await wrapper.get('button').trigger('click')

		expect(wrapper.emitted('click')).toBeUndefined()
		expect(wrapper.text()).toBe('Clearing the cache…')
		await wrapper.setProps({ busy: false })
		await wrapper.get('button').trigger('click')
		expect(wrapper.emitted('click')).toHaveLength(1)
		expect(wrapper.text()).toBe('Clear cache')
		wrapper.unmount()
	})
})
