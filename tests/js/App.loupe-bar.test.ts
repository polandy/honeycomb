// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { logger } from '../../src/shared/logger.ts'
import { decidedFlags, mountApp, openCull } from './app-cull.ts'

enableAutoUnmount(afterEach)

const loupe = (wrapper: AppWrapper) => wrapper.findComponent(PhotoLoupe)
const statusLine = (wrapper: AppWrapper) => loupe(wrapper).find('.loupe-status-line')
const loupeButton = (wrapper: AppWrapper, label: string) => loupe(wrapper).find(`.loupe-bar button[aria-label="${label}"]`)
const shownName = (wrapper: AppWrapper) => loupe(wrapper).find('h2').text()

/** The app with the cull open and the loupe on its first photo, painted, the bar shown. */
async function openBarLoupe(props: Record<string, unknown> = {}) {
	const mounted = mountApp(props)
	await openCull(mounted.wrapper)
	mounted.wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
	await flushPromises()
	await paint(mounted.wrapper)
	return mounted
}

/** Fires the load of the shown photo's image. */
async function paint(wrapper: AppWrapper) {
	await loupe(wrapper).findAll('.loupe-stage__image').find((image) => image.attributes('alt') !== '')!.trigger('load')
	await flushPromises()
}

describe('App: the loupe bar', () => {
	// spec: LOUPE-002.26
	it('says a reject in the status line, not in a toast, and Undo says what it took back', async () => {
		const { wrapper } = await openBarLoupe()
		const first = shownName(wrapper)
		expect(loupeButton(wrapper, 'Undo').attributes('disabled')).toBeDefined()

		await loupeButton(wrapper, 'Reject').trigger('click')
		await flushPromises()

		expect(statusLine(wrapper).text()).toBe(`Rejected ${first}`)
		expect(wrapper.findComponent(UndoToast).props('toast')).toBeNull()
		expect(shownName(wrapper)).not.toBe(first)

		await loupeButton(wrapper, 'Undo').trigger('click')
		await flushPromises()

		expect(statusLine(wrapper).text()).toBe(`Undid: Rejected ${first}`)
	})

	// spec: LOUPE-002.25
	it('shows the photo of the step Undo takes back, unflagged, and disables Undo once nothing is left', async () => {
		const { wrapper } = await openBarLoupe()
		const first = shownName(wrapper)
		await loupeButton(wrapper, 'Reject').trigger('click')
		await flushPromises()
		await paint(wrapper)
		const second = shownName(wrapper)
		await loupeButton(wrapper, 'Reject').trigger('click')
		await flushPromises()

		await loupeButton(wrapper, 'Undo').trigger('click')
		await flushPromises()
		expect(shownName(wrapper)).toBe(second)
		await loupeButton(wrapper, 'Undo').trigger('click')
		await flushPromises()

		expect(shownName(wrapper)).toBe(first)
		expect(decidedFlags(wrapper)).toEqual([])
		expect(loupeButton(wrapper, 'Undo').attributes('disabled')).toBeDefined()
	})

	// spec: LOUPE-002.29
	it('keeps the flag and the photo when the save fails, says Not saved with Try again, which repeats the reject', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		let failing = true
		const { wrapper } = await openBarLoupe({ flags: { save: async () => (failing ? Promise.reject(new Error('500')) : { saved: [], skipped: [] }), takeOver: async () => ({ saved: [], skipped: [] }) } })
		const first = shownName(wrapper)

		await loupeButton(wrapper, 'Reject').trigger('click')
		await flushPromises()

		expect(decidedFlags(wrapper)).toEqual([])
		expect(shownName(wrapper)).toBe(first)
		expect(statusLine(wrapper).text()).toBe(`Not saved: ${first} Try again`)
		expect(wrapper.findComponent(UndoToast).props('toast')).toBeNull()
		failing = false

		await statusLine(wrapper).find('button').trigger('click')
		await flushPromises()

		expect(decidedFlags(wrapper)).toEqual(['1 rejected'])
	})

	// spec: SETTINGS-001.40, LOUPE-002.8
	it('keeps the undo toast per flag with the setting Pick, Unflag, Reject', async () => {
		const { wrapper } = await openBarLoupe({ loadSettings: async () => ({ flagButtons: 'pickUnflagReject' }) })
		const first = shownName(wrapper)

		await loupe(wrapper).find('button[aria-label="Reject"]').trigger('click')
		await flushPromises()

		expect(wrapper.findComponent(UndoToast).props('toast')!.message).toBe(`Rejected ${first}`)
		expect(statusLine(wrapper).exists()).toBe(false)
	})
})
