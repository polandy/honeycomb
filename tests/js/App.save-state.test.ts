// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import SaveState from '../../src/components/SaveState.vue'
import { logger } from '../../src/shared/logger.ts'
import { mountApp, openCull, sidecarApi } from './app-cull.ts'
import { fakeScheduler } from './fake-scheduler.ts'

enableAutoUnmount(afterEach)

/** The toolbar with only its saveState slot. */
const ToolbarSlot = defineComponent({ setup: (_props, { slots }) => () => h('div', slots.saveState?.()) })

async function press(key: string) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
	await flushPromises()
}

const state = (wrapper: ReturnType<typeof mountApp>['wrapper']) => wrapper.find('[role="status"].save-state')

describe('App: the save state', () => {
	// spec: XMP-008.22
	it('says Saving… until the held flag save answers, then All saved', async () => {
		let answer = () => {}
		const scheduler = fakeScheduler()
		const { wrapper } = mountApp({ sidecars: sidecarApi(), schedule: scheduler.schedule, flags: { save: () => new Promise((resolve) => (answer = () => resolve({ saved: [], skipped: [] }))), takeOver: async () => ({ saved: [], skipped: [] }) } }, [], { GridToolbar: ToolbarSlot })
		await openCull(wrapper)
		expect(state(wrapper).text()).toContain('All saved')

		await press('ArrowRight')
		await press('p')
		expect(state(wrapper).text()).toContain('Saving…')
		expect(state(wrapper).attributes('data-settled')).toBeUndefined()

		answer()
		await flushPromises()
		expect(state(wrapper).text()).toContain('Saving…')

		scheduler.fire()
		await flushPromises()
		expect(state(wrapper).text()).toContain('All saved')
		expect(state(wrapper).attributes('data-settled')).toBe('true')
	})

	// spec: XMP-008.22
	it('says Saving… while a rating waits for its sidecars to be read', async () => {
		let answer = () => {}
		const read = new Promise<never[]>((resolve) => (answer = () => resolve([])))
		const scheduler = fakeScheduler()
		const { wrapper } = mountApp({ sidecars: { ...sidecarApi(), lookupXmpCache: () => read }, schedule: scheduler.schedule }, [], { GridToolbar: ToolbarSlot })
		await openCull(wrapper)
		await press('ArrowRight')
		expect(state(wrapper).text()).toContain('All saved')

		await press('3')
		expect(state(wrapper).text()).toContain('Saving…')

		answer()
		await flushPromises()
		scheduler.fire()
		await flushPromises()
		expect(state(wrapper).text()).toContain('All saved')
	})

	// spec: XMP-008.22
	it('says Not saved after a failed save was taken back, and All saved again after the next success', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		let failing = true
		const scheduler = fakeScheduler()
		const { wrapper } = mountApp({ sidecars: sidecarApi(), schedule: scheduler.schedule, flags: { save: async () => (failing ? Promise.reject(new Error('500')) : { saved: [], skipped: [] }), takeOver: async () => ({ saved: [], skipped: [] }) } }, [], { GridToolbar: ToolbarSlot })
		await openCull(wrapper)

		await press('ArrowRight')
		await press('p')
		scheduler.fire()
		await flushPromises()
		expect(state(wrapper).text()).toContain('Not saved')

		failing = false
		await press('x')
		scheduler.fire()
		await flushPromises()
		expect(state(wrapper).text()).toContain('All saved')
	})

	// spec: XMP-008.22
	it('says Not saved after a sidecar write failed and was taken back', async () => {
		const scheduler = fakeScheduler()
		const sidecars = { ...sidecarApi(), saveSidecars: async (items: readonly unknown[]) => items.map(() => ({ result: 'failed' as const })) }
		const { wrapper } = mountApp({ sidecars, schedule: scheduler.schedule }, [], { GridToolbar: ToolbarSlot })
		await openCull(wrapper)

		await press('ArrowRight')
		await press('3')
		scheduler.fire()
		await flushPromises()
		expect(state(wrapper).text()).toContain('Not saved')
	})

	// spec: XMP-008.22
	it('says All saved while only the ETag record of a written sidecar is open', async () => {
		const scheduler = fakeScheduler()
		const flags = { save: async () => ({ saved: [], skipped: [] }), takeOver: async () => ({ saved: [], skipped: [] }), saveSidecarEtags: () => new Promise<never>(() => undefined) }
		const { wrapper } = mountApp({ sidecars: sidecarApi(), schedule: scheduler.schedule, flags }, [], { GridToolbar: ToolbarSlot })
		await openCull(wrapper)

		await press('ArrowRight')
		await press('p')
		scheduler.fire()
		await flushPromises()

		expect(wrapper.find('[data-writes-pending]').exists()).toBe(true)
		expect(state(wrapper).text()).toContain('All saved')
		expect(state(wrapper).attributes('data-settled')).toBe('true')
	})

	// spec: XMP-008.22
	it('shows the save state in the loupe top bar too', async () => {
		const { wrapper } = mountApp({ sidecars: sidecarApi() }, [], { PhotoLoupe: false })
		await openCull(wrapper)
		expect(wrapper.findAllComponents(SaveState)).toHaveLength(0)
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 1)
		await flushPromises()
		expect(wrapper.findComponent(SaveState).exists()).toBe(true)
		expect(wrapper.findComponent(SaveState).text()).toContain('All saved')
	})
})
