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

const REJECT = { kind: 'flag', flag: 'rejected' } as const
const loupe = (wrapper: AppWrapper) => wrapper.findComponent(PhotoLoupe)
const shownName = (wrapper: AppWrapper): string => loupe(wrapper).props('pictures')[loupe(wrapper).props('index')]!.baseName
const toast = (wrapper: AppWrapper) => wrapper.findComponent(UndoToast).props('toast')

/** The app with the cull open and the loupe on its first photo, which says whether its bar shows. */
async function openLoupe(barShown: boolean, props: Record<string, unknown> = {}) {
	const mounted = mountApp(props)
	await openCull(mounted.wrapper)
	mounted.wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
	await flushPromises()
	loupe(mounted.wrapper).vm.$emit('barShown', barShown)
	await flushPromises()
	return mounted
}

/** Asks for a reject of the shown photo, and the move on to the next as the loupe makes it. */
async function rejectShown(wrapper: AppWrapper) {
	const index = loupe(wrapper).props('index') as number
	loupe(wrapper).vm.$emit('decide', REJECT, loupe(wrapper).props('pictures')[index])
	loupe(wrapper).vm.$emit('update:index', index + 1)
	await flushPromises()
}

describe('App: the loupe bar', () => {
	// spec: LOUPE-002.26
	it('says a reject in the status line, not in a toast, and Undo says what it took back', async () => {
		const { wrapper } = await openLoupe(true)
		const first = shownName(wrapper)
		expect(loupe(wrapper).props('undoable')).toBe(false)

		await rejectShown(wrapper)

		expect(loupe(wrapper).props('status')).toEqual({ text: `Rejected ${first}`, failed: false })
		expect(toast(wrapper)).toBeNull()
		expect(loupe(wrapper).props('undoable')).toBe(true)

		loupe(wrapper).vm.$emit('undo')
		await flushPromises()

		expect(loupe(wrapper).props('status')).toEqual({ text: `Undid: Rejected ${first}`, failed: false })
	})

	// spec: LOUPE-002.25
	it('shows the photo of the step Undo takes back, unflagged, and has nothing left to undo after the first', async () => {
		const { wrapper } = await openLoupe(true)
		const first = shownName(wrapper)
		await rejectShown(wrapper)
		const second = shownName(wrapper)
		await rejectShown(wrapper)

		loupe(wrapper).vm.$emit('undo')
		await flushPromises()
		expect(shownName(wrapper)).toBe(second)
		loupe(wrapper).vm.$emit('undo')
		await flushPromises()

		expect(shownName(wrapper)).toBe(first)
		expect(decidedFlags(wrapper)).toEqual([])
		expect(loupe(wrapper).props('undoable')).toBe(false)
	})

	// spec: LOUPE-002.29
	it('keeps the flag and the photo when the save fails, says Not saved with Try again, which repeats the reject', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		let failing = true
		const { wrapper } = await openLoupe(true, { flags: { save: async () => (failing ? Promise.reject(new Error('500')) : { saved: [], skipped: [] }), takeOver: async () => ({ saved: [], skipped: [] }) } })
		const first = shownName(wrapper)

		await rejectShown(wrapper)

		expect(decidedFlags(wrapper)).toEqual([])
		expect(shownName(wrapper)).toBe(first)
		expect(loupe(wrapper).props('status')).toEqual({ text: `Not saved: ${first}`, failed: true })
		expect(toast(wrapper)?.kind).not.toBe('error')
		failing = false

		loupe(wrapper).vm.$emit('retry')
		await flushPromises()

		expect(decidedFlags(wrapper)).toEqual(['1 rejected'])
		expect(loupe(wrapper).props('status')).toBeNull()
	})

	// spec: SETTINGS-001.40, LOUPE-002.8
	it('keeps the undo toast per flag without the bar', async () => {
		const { wrapper } = await openLoupe(false)
		const first = shownName(wrapper)

		await rejectShown(wrapper)

		expect(toast(wrapper)!.message).toBe(`Rejected ${first}`)
		expect(toast(wrapper)!.action?.label).toBe('Undo')
		expect(loupe(wrapper).props('status')).toBeNull()
	})

	it('forgets the status line when the loupe closes', async () => {
		const { wrapper } = await openLoupe(true)
		await rejectShown(wrapper)
		loupe(wrapper).vm.$emit('close')
		await flushPromises()
		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		expect(loupe(wrapper).props('status')).toBeNull()
	})
})
