// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { StoredDecision } from '../../src/logic/decision.ts'
import type { MoveRequestFile, Probe } from '../../src/logic/move-plan.ts'
import type { MoveFlow } from '../../src/move/move-flow.ts'
import type { AppWrapper } from './app-cull.ts'

import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DeleteSummary from '../../src/components/DeleteSummary.vue'
import FoldersHome from '../../src/components/FoldersHome.vue'
import JobStrip from '../../src/components/JobStrip.vue'
import MoveDialogs from '../../src/components/MoveDialogs.vue'
import PhotoGrid from '../../src/components/PhotoGrid.vue'
import PhotoLoupe from '../../src/components/PhotoLoupe.vue'
import RejectReview from '../../src/components/RejectReview.vue'
import SettingsDialog from '../../src/components/SettingsDialog.vue'
import ShortcutSheet from '../../src/components/ShortcutSheet.vue'
import UndoToast from '../../src/components/UndoToast.vue'
import { logger } from '../../src/shared/logger.ts'
import { decidedRows, ENTRIES, mountApp, NO_REJECTS_RUN, openCull, stored, toolbarProps } from './app-cull.ts'
import { DialogStub } from './components/stubs.ts'
import { fakeScheduler } from './fake-scheduler.ts'
import { allMoved } from './move-fixtures.ts'
import { fakeRejectsRun } from './trash/fake-rejects-run.ts'

const REJECTED = [stored(1, 'rejected'), stored(2, 'rejected'), stored(3, 'rejected')]
const PROTECTED = 'Deleting and moving is turned off by the administrator.'
const PROTECTED_ANSWER = Object.assign(new Error('Forbidden'), { response: { status: 403, data: { error: 'protected' } } })

/** The app on the cull with the switch as given; the delete run and the move endpoint record each request and answer `answer`. */
async function openApp(originalsProtected: boolean, decisions: StoredDecision[] = [], answer: ((request: unknown[][]) => Promise<unknown>) | null = null) {
	const server = fakeRejectsRun()
	if (answer !== null) {
		vi.mocked(server.api.start).mockImplementation(async () => (await answer([])) as null)
	}
	const moved: MoveRequestFile[][][] = []
	const movePictures = async (request: MoveRequestFile[][]) => {
		moved.push(request)
		return answer === null ? allMoved()(request) : answer(request)
	}
	const probeTargets = async (folders: readonly string[], sources: readonly string[]): Promise<Probe> => ({ folders: folders.map((path) => ({ path, storage: '/', children: [] })), sources: sources.map((path) => ({ path, storage: '/' })) })
	const mounted = mountApp({ originalsProtected: () => originalsProtected, rejects: { ...NO_REJECTS_RUN, run: server.api }, move: { probeTargets, movePictures }, listEntries: async () => ({ entries: ENTRIES }), schedule: fakeScheduler().schedule, loadSettings: async () => ({ moveJobCodes: ['Trip'] }) }, decisions, { NcDialog: DialogStub, ShortcutSheet: true })
	await openCull(mounted.wrapper)
	return { ...mounted, server, moved }
}

async function press(key: string, fields: KeyboardEventInit = {}) {
	document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...fields }))
	await flushPromises()
}

const flowOf = (wrapper: AppWrapper): MoveFlow => wrapper.findComponent(MoveDialogs).props('flow')
const toastOf = (wrapper: AppWrapper) => wrapper.findComponent(UndoToast)
const toastButtons = (wrapper: AppWrapper) => toastOf(wrapper).findAll('button').map((each) => each.text())

/** Chooses `/Out` and confirms the move. */
async function moveToOut(wrapper: AppWrapper) {
	flowOf(wrapper).choose('/Out')
	await flushPromises()
	await flowOf(wrapper).confirm()
	await flushPromises()
}

enableAutoUnmount(afterEach)

describe('App: protected originals', () => {
	// spec: DELETE-002.37
	it('does nothing by Delete, shows no toast and sends no trash request', async () => {
		const { wrapper, server } = await openApp(true)

		await press('Delete')

		expect(wrapper.findComponent(DeleteSummary).exists()).toBe(false)
		expect(toastOf(wrapper).props('toast')).toBeNull()
		expect(server.api.start).not.toHaveBeenCalled()
	})

	// spec: DELETE-002.37
	it('sends the trash request by Delete while the switch is off', async () => {
		const { wrapper, server } = await openApp(false)

		await press('Delete')
		wrapper.findComponent(DeleteSummary).vm.$emit('confirm')
		await flushPromises()

		expect(server.api.start).toHaveBeenCalledTimes(1)
	})

	// spec: DELETE-002.37
	it('opens no review by Ctrl+Backspace and offers none when the loupe decided the last photo', async () => {
		const { wrapper } = await openApp(true, REJECTED)

		await press('Backspace', { ctrlKey: true })
		expect(wrapper.findComponent(RejectReview).exists()).toBe(false)
		expect(toastOf(wrapper).props('toast')).toBeNull()

		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		wrapper.findComponent(PhotoLoupe).vm.$emit('allDecided')
		await flushPromises()
		expect(toastOf(wrapper).text()).toBe('All photos decided')
		expect(toastButtons(wrapper)).not.toContain('Review rejects')
	})

	// spec: DELETE-002.37
	it('opens the review by Ctrl+Backspace while the switch is off', async () => {
		const { wrapper } = await openApp(false, REJECTED)

		await press('Backspace', { ctrlKey: true })

		expect(wrapper.findComponent(RejectReview).exists()).toBe(true)
	})

	// spec: DELETE-002.37
	it('still saves the reject flag', async () => {
		const { wrapper } = await openApp(true)

		await press('x')

		expect(decidedRows(wrapper).map(({ fileId, flag }) => `${fileId} ${flag}`)).toEqual(['1 rejected'])
	})

	// spec: MOVE-004.31
	it('does nothing by M, shows no toast and sends no move request', async () => {
		const { wrapper, moved } = await openApp(true)

		await press('m')

		expect(flowOf(wrapper).pictures.value).toBeNull()
		expect(toastOf(wrapper).props('toast')).toBeNull()
		expect(moved).toEqual([])
	})

	// spec: MOVE-004.31
	it('sends the move request by M while the switch is off', async () => {
		const { wrapper, moved } = await openApp(false)

		await press('m')
		await moveToOut(wrapper)

		expect(moved).toHaveLength(1)
	})

	// spec: DELETE-002.37, MOVE-004.31, DELETE-003.15
	it('hands the switch to the toolbar, the loupe, Folders and the settings, and leaves the keys out of the sheet', async () => {
		const { wrapper } = await openApp(true)
		expect(toolbarProps(wrapper).originalsProtected).toBe(true)
		expect(wrapper.findComponent(FoldersHome).props('originalsProtected')).toBe(true)
		expect(wrapper.findComponent(SettingsDialog).props('originalsProtected')).toBe(true)
		await press('?', { shiftKey: true })
		expect(wrapper.findComponent(ShortcutSheet).props('hidden')).toEqual(new Set(['delete', 'review-rejects', 'move']))

		wrapper.findComponent(PhotoGrid).vm.$emit('open', 0)
		await flushPromises()
		expect(wrapper.findComponent(PhotoLoupe).props('capabilities')).toMatchObject({ delete: false, move: false, removeRaws: false, keepRaw: true })
	})

	// spec: DELETE-002.37, MOVE-004.31
	it('hands nothing on while the switch is off', async () => {
		const { wrapper } = await openApp(false)

		expect(toolbarProps(wrapper).originalsProtected).toBe(false)
		expect(wrapper.findComponent(SettingsDialog).props('originalsProtected')).toBe(false)
		await press('?', { shiftKey: true })
		expect(wrapper.findComponent(ShortcutSheet).props('hidden')).toBeUndefined()
	})

	// spec: DELETE-002.38
	it('names the switch in the strip when the server refuses a delete, with no toast', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { wrapper } = await openApp(false, [], () => Promise.reject(PROTECTED_ANSWER))

		await press('Delete')
		wrapper.findComponent(DeleteSummary).vm.$emit('confirm')
		await flushPromises()

		expect(wrapper.findComponent(JobStrip).text()).toContain(PROTECTED)
		expect(toastOf(wrapper).props('toast')).toBeNull()
	})

	// spec: MOVE-004.32
	it('names the switch with Reload folder when the server refuses a move', async () => {
		vi.spyOn(logger, 'error').mockImplementation(() => undefined)
		const { wrapper } = await openApp(false, [], () => Promise.reject(PROTECTED_ANSWER))

		await press('m')
		await moveToOut(wrapper)

		expect(toastOf(wrapper).props('toast')!.message).toBe(PROTECTED)
		expect(toastButtons(wrapper)).toContain('Reload folder')
	})
})
