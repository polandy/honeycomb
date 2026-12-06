// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FlagAnswer } from '../../src/cull/flags-api.ts'
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import LeaveCullDialog from '../../src/components/LeaveCullDialog.vue'
import { decidedFlags, mountApp, openCull, sidecarApi } from './app-cull.ts'
import { fakeScheduler } from './fake-scheduler.ts'

enableAutoUnmount(afterEach)

/** Presses a key on the page. */
async function press(key: string) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
	await flushPromises()
}

/** Fires `beforeunload` at the window and says whether the browser was asked to prompt. */
function leave(): boolean {
	const event = new Event('beforeunload', { cancelable: true })
	window.dispatchEvent(event)
	return event.defaultPrevented
}

describe('App: leaving with unsaved decisions asks first', () => {
	// spec: XMP-008.19
	it('asks while a flag save is unanswered, and not once it saved', async () => {
		let answer = (_saved: FlagAnswer) => {}
		const { wrapper } = mountApp({
			loadSettings: async () => ({ writeFlagsToXmp: false }),
			flags: { save: () => new Promise<FlagAnswer>((resolve) => (answer = resolve)), lookup: async () => [], takeOver: async () => ({ saved: [], skipped: [] }), saveSidecarEtags: async () => ({ saved: [], skipped: [] }) },
		})
		await openCull(wrapper)
		expect(leave()).toBe(false)

		await press('ArrowRight')
		await press('p')
		expect(leave()).toBe(true)

		answer({ saved: [1], skipped: [] })
		await flushPromises()
		expect(decidedFlags(wrapper)).toEqual(['1 picked'])
		expect(leave()).toBe(false)
	})

	// spec: XMP-008.19
	it('asks while a picture\'s sidecar write is held, and not once the idle time wrote it', async () => {
		const saves: SidecarSaveItem[][] = []
		const scheduler = fakeScheduler()
		const { wrapper } = mountApp({ sidecars: sidecarApi(saves), schedule: scheduler.schedule })
		await openCull(wrapper)

		await press('ArrowRight')
		await press('3')
		expect(saves).toEqual([])
		expect(leave()).toBe(true)

		scheduler.fire()
		await flushPromises()
		expect(saves).toHaveLength(1)
		expect(leave()).toBe(false)
	})
})

describe('App: leaving the cull inside the app asks while a save is pending', () => {
	/** An app whose flag save stays unanswered until `answer` is called, with the address changes the test fires. */
	function held() {
		let answer = (_saved: FlagAnswer) => {}
		let hash = ''
		let changed = () => {}
		const written: string[] = []
		const mounted = mountApp({
			loadSettings: async () => ({ writeFlagsToXmp: false }),
			flags: { save: () => new Promise<FlagAnswer>((resolve) => (answer = resolve)), lookup: async () => [], takeOver: async () => ({ saved: [], skipped: [] }), saveSidecarEtags: async () => ({ saved: [], skipped: [] }) },
			location: { read: () => hash, write: (next: string) => written.push(next) },
			onHashChange: (run: () => void) => {
				changed = run
				return () => undefined
			},
		})
		return { ...mounted, written, answer: (saved: FlagAnswer) => answer(saved), back: () => {
			hash = ''
			changed()
		} }
	}
	const asking = (wrapper: ReturnType<typeof mountApp>['wrapper']) => wrapper.findComponent(LeaveCullDialog).exists()

	// spec: XMP-008.23
	it('asks on the Library link, stays on Cancel, and leaves on Leave', async () => {
		const { wrapper } = held()
		await openCull(wrapper)
		await press('ArrowRight')
		await press('p')

		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()
		expect(asking(wrapper)).toBe(true)
		wrapper.findComponent(LeaveCullDialog).vm.$emit('cancel')
		await flushPromises()
		expect(asking(wrapper)).toBe(false)

		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()
		wrapper.findComponent(LeaveCullDialog).vm.$emit('confirm')
		await flushPromises()
		expect(asking(wrapper)).toBe(false)
	})

	// spec: XMP-008.23
	it('leaves at once without asking once the save answered', async () => {
		const { wrapper, answer } = held()
		await openCull(wrapper)
		await press('ArrowRight')
		await press('p')
		answer({ saved: [1], skipped: [] })
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('openFolders')
		await flushPromises()

		expect(asking(wrapper)).toBe(false)
	})

	// spec: XMP-008.23
	it('asks when back leaves the cull address, and puts the address back on Cancel', async () => {
		const { wrapper, written, back } = held()
		await openCull(wrapper)
		await press('ArrowRight')
		await press('p')
		written.length = 0

		back()
		await flushPromises()
		expect(asking(wrapper)).toBe(true)
		wrapper.findComponent(LeaveCullDialog).vm.$emit('cancel')
		await flushPromises()

		expect(written).toHaveLength(1)
		expect(written[0]).toContain('#cull=')
	})
})
