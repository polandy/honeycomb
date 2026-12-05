// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { FlagAnswer } from '../../src/cull/flags-api.ts'
import type { SidecarSaveItem } from '../../src/logic/sidecar-sync.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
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
			flags: { save: () => new Promise<FlagAnswer>((resolve) => (answer = resolve)), takeOver: async () => ({ saved: [], skipped: [] }), saveSidecarEtags: async () => ({ saved: [], skipped: [] }) },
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
