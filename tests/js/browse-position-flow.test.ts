// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { BrowsePosition } from '../../src/logic/browse-position.ts'
import type { PageView } from '../../src/logic/browse-preset.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'

import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { useBrowsePosition } from '../../src/browse/browse-position-flow.ts'
import { logger } from '../../src/shared/logger.ts'

const B = { paths: ['/Photos/2026/B'], subfolders: false }

/** The flow on a page in the Browse view, with a schedule and page hide the test runs by hand. */
function flow(stored: () => Promise<unknown> = () => Promise.resolve({ browse_position: null })) {
	const folderSet = shallowRef<FolderSet | null>(null)
	const pageView = ref<PageView>('browse')
	const hidden = ref(false)
	const shown = ref<number | null>(null)
	const saved: BrowsePosition[] = []
	const save = vi.fn((position: BrowsePosition) => {
		saved.push(position)
		return Promise.resolve()
	})
	const timers: { run: () => void, ms: number, cancelled: boolean }[] = []
	let hide = () => {}
	const position = effectScope().run(() => useBrowsePosition({
		folderSet: () => folderSet.value,
		pageView: () => pageView.value,
		hidden: () => hidden.value,
		shown: () => shown.value,
		viewState: stored,
		save,
		schedule: (run, ms) => {
			const timer = { run, ms, cancelled: false }
			timers.push(timer)
			return () => (timer.cancelled = true)
		},
		onPageHide: (run) => {
			hide = run
			return () => {}
		},
	}))!
	/** Runs the timers that are still waiting. */
	const elapse = () => timers.filter((timer) => !timer.cancelled).forEach((timer) => {
		timer.cancelled = true
		timer.run()
	})
	return { position, folderSet, pageView, hidden, shown, saved, save, timers, elapse, hide: () => hide() }
}

describe('useBrowsePosition', () => {
	beforeEach(() => vi.spyOn(logger, 'error').mockImplementation(() => undefined))
	afterEach(() => vi.restoreAllMocks())

	// spec: BROWSE-004.1
	it('writes the folder at once when it opens in Browse', async () => {
		const { folderSet, saved } = flow()

		folderSet.value = B
		await nextTick()

		expect(saved).toEqual([{ path: '/Photos/2026/B', subfolders: false, fileId: null }])
	})

	// spec: BROWSE-004.6
	it('writes the focused photo once after 2 s of rest, none for the photos stepped over', async () => {
		const { position, folderSet, saved, timers, elapse } = flow()
		folderSet.value = B
		await nextTick()

		for (const fileId of [300, 301, 302, 305]) {
			position.focus(fileId)
			await nextTick()
		}
		expect(saved).toHaveLength(1)
		expect(timers.at(-1)!.ms).toBe(2000)
		elapse()

		expect(saved).toEqual([{ path: '/Photos/2026/B', subfolders: false, fileId: null }, { path: '/Photos/2026/B', subfolders: false, fileId: 305 }])
	})

	// spec: BROWSE-004.1
	it('writes the waiting position at once when the page hides, and only once', async () => {
		const { position, folderSet, saved, elapse, hide } = flow()
		folderSet.value = B
		await nextTick()
		position.focus(310)
		await nextTick()

		hide()
		elapse()
		hide()

		expect(saved.map((each) => each.fileId)).toEqual([null, 310])
	})

	// spec: BROWSE-004.1
	it('takes the loupe\'s photo over the grid\'s focus', async () => {
		const { position, folderSet, shown, saved, elapse } = flow()
		folderSet.value = B
		await nextTick()
		position.focus(300)
		shown.value = 4711
		await nextTick()
		elapse()

		expect(saved.at(-1)).toEqual({ path: '/Photos/2026/B', subfolders: false, fileId: 4711 })
	})

	const unwritten: [string, (state: ReturnType<typeof flow>) => void][] = [
		['in the Cull view', (state) => (state.pageView.value = 'cull')],
		['under Folders', (state) => (state.hidden.value = true)],
		['for several folders', (state) => (state.folderSet.value = { paths: ['/A', '/B'], subfolders: false })],
		['with excluded subfolders', (state) => (state.folderSet.value = { paths: ['/A'], subfolders: true, excluded: ['/A/x'] })],
	]

	// spec: BROWSE-004.2
	it.each(unwritten)('writes nothing %s', async (_case, arrange) => {
		const state = flow()
		state.folderSet.value = B
		arrange(state)
		if (state.folderSet.value === B) {
			state.folderSet.value = { paths: ['/Photos/2026/C'], subfolders: false }
		}
		await nextTick()

		expect(state.saved).toEqual([])
	})

	// spec: BROWSE-004.7
	it('logs a failed write, shows nothing and sends the then current position with the next write', async () => {
		const { position, folderSet, save, saved, elapse } = flow()
		const failure = new Error('500')
		save.mockImplementationOnce(() => Promise.reject(failure))
		folderSet.value = B
		await flushPromises()
		expect(vi.mocked(logger.error)).toHaveBeenCalledWith('Could not save the Browse position', { error: failure })

		position.focus(305)
		await nextTick()
		elapse()

		expect(saved.at(-1)).toEqual({ path: '/Photos/2026/B', subfolders: false, fileId: 305 })
	})

	// spec: BROWSE-004.7
	it('sends the same position again after a failed write', async () => {
		const { folderSet, save, pageView } = flow()
		save.mockImplementationOnce(() => Promise.reject(new Error('500')))
		folderSet.value = B
		await flushPromises()
		pageView.value = 'cull'
		await nextTick()
		pageView.value = 'browse'
		await nextTick()

		expect(save).toHaveBeenCalledTimes(2)
	})

	// spec: BROWSE-006.3
	it('remembers the photo focused in each folder of the visit', async () => {
		const { position, folderSet } = flow()
		folderSet.value = B
		position.focus(310)
		folderSet.value = { paths: ['/Photos/2026/A'], subfolders: false }
		position.focus(12)

		expect(position.focusOf('/Photos/2026/B')).toBe(310)
		expect(position.focusOf('/Photos/2026/A')).toBe(12)
		expect(position.focusOf('/Photos/2026/C')).toBeNull()
	})

	// spec: BROWSE-004.1
	it('reads the stored position, and prefers the one written in this visit', async () => {
		const stored = { path: '/Photos/2026/A', subfolders: true, fileId: 7 }
		const { position, folderSet } = flow(() => Promise.resolve({ browse_position: stored }))

		expect(await position.stored()).toEqual(stored)
		folderSet.value = B
		await nextTick()
		expect(await position.stored()).toEqual({ path: '/Photos/2026/B', subfolders: false, fileId: null })
	})

	// spec: BROWSE-004.5
	it('has no position when none is stored, and logs one that cannot be read', async () => {
		const failure = new Error('offline')

		expect(await flow().position.stored()).toBeNull()
		expect(await flow(() => Promise.resolve(null)).position.stored()).toBeNull()
		expect(await flow(() => Promise.resolve({ browse_position: { path: 7 } })).position.stored()).toBeNull()
		expect(await flow(() => Promise.reject(failure)).position.stored()).toBeNull()
		expect(vi.mocked(logger.error)).toHaveBeenCalledWith('Could not read the Browse position', { error: failure })
	})

	// spec: BROWSE-004.8
	it('writes no fileId of the previous folder when a step leaves its photo shown', async () => {
		const { folderSet, shown, saved } = flow()
		folderSet.value = B
		shown.value = 7
		await nextTick()
		folderSet.value = { paths: ['/Photos/2026/C'], subfolders: false }
		await nextTick()
		expect(saved.at(-1)).toEqual({ path: '/Photos/2026/C', subfolders: false, fileId: null })
		shown.value = 9
		await nextTick()
		expect(saved.every((position) => position.path !== '/Photos/2026/C' || position.fileId !== 7)).toBe(true)
	})
})
