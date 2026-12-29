import type { PageView } from '../../src/logic/browse-preset.ts'
import type { FolderSet } from '../../src/logic/folder-set.ts'

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useCullLocation } from '../../src/cull/cull-location-flow.ts'
import { locationHash } from '../../src/logic/cull-location.ts'
import { logger } from '../../src/shared/logger.ts'

vi.mock('../../src/shared/logger.ts', () => ({ logger: { error: vi.fn() } }))

afterEach(() => vi.clearAllMocks())

const SET = { paths: ['/Trip', '/Home'], subfolders: false }
const FOLDER = { paths: ['/Photos/A'], subfolders: false }
const NO_BROWSE = () => Promise.resolve(null)
const NO_CULL = () => Promise.resolve()

describe('useCullLocation', () => {
	// spec: DECISIONS-002.17
	it('logs a restore that fails and still keeps the address on the cull', async () => {
		const logged = vi.mocked(logger.error)
		const written: string[] = []
		const failure = new Error('gone')
		const fileId = ref<number | null>(7)

		effectScope().run(() => useCullLocation(
			{ read: () => locationHash(SET, 7), write: (hash) => written.push(hash), push: vi.fn(), entry: () => 0, back: () => undefined },
			{ folderSet: () => SET, pageView: () => 'cull', shownFileId: () => fileId.value },
			{ cull: () => Promise.reject(failure), browse: NO_BROWSE },
		))
		await flushPromises()

		expect(logged).toHaveBeenCalledWith('Could not open the cull the address names', { error: failure })
		expect(written).toEqual([locationHash(SET, 7)])
	})

	// spec: XMP-008.23
	it('clears the address while the folders list covers the cull, and restores it after', () => {
		const written: string[] = []
		const hidden = ref(true)

		effectScope().run(() => useCullLocation(
			{ read: () => '', write: (hash) => written.push(hash), push: vi.fn(), entry: () => 0, back: () => undefined },
			{ folderSet: () => SET, pageView: () => 'cull', shownFileId: () => null, hidden: () => hidden.value },
			{ cull: () => Promise.resolve(), browse: NO_BROWSE },
		))
		hidden.value = false

		return nextTick().then(() => expect(written).toEqual(['', locationHash(SET, null)]))
	})

	/** A browser address that records each entry written in place or added. */
	function address(start: string) {
		const entries = [start]
		const api = {
			read: () => entries.at(-1)!,
			write: (hash: string) => (entries[entries.length - 1] = hash),
			push: (hash: string) => entries.push(hash),
			entry: () => entries.length - 1,
			back: () => undefined,
		}
		return { api, entries }
	}

	// spec: BROWSE-006.3, BROWSE-006.4
	it('adds an entry when another folder opens and replaces it for the view, subfolders and the loupe', async () => {
		const { api, entries } = address('')
		const folderSet = ref<FolderSet>(FOLDER)
		const view = ref<PageView>('browse')
		const fileId = ref<number | null>(null)

		effectScope().run(() => useCullLocation(api, { folderSet: () => folderSet.value, pageView: () => view.value, shownFileId: () => fileId.value }, { cull: NO_CULL, browse: NO_BROWSE }))
		expect(entries).toEqual(['#/browse/Photos/A?v=1'])

		folderSet.value = { paths: ['/Photos/B'], subfolders: false }
		await nextTick()
		fileId.value = 1
		await nextTick()
		fileId.value = 10
		await nextTick()
		view.value = 'cull'
		await nextTick()
		folderSet.value = { paths: ['/Photos/B'], subfolders: true }
		await nextTick()

		expect(entries).toEqual(['#/browse/Photos/A?v=1', '#/browse/Photos/B?v=1&sub=1&view=cull&photo=10'])
	})

	// spec: BROWSE-006.7
	it('opens the folder of a Browse address and then follows the cull', async () => {
		const { api, entries } = address('#/browse/Photos/2026/B?v=1&photo=4711')
		const folderSet = ref<FolderSet | null>(null)
		const browse = vi.fn(() => {
			folderSet.value = { paths: ['/Photos/2026/B'], subfolders: false }
			return Promise.resolve(folderSet.value)
		})
		const cull = vi.fn(() => Promise.resolve())

		effectScope().run(() => useCullLocation(api, { folderSet: () => folderSet.value, pageView: () => 'browse', shownFileId: () => null }, { cull, browse }))
		await flushPromises()

		expect(browse).toHaveBeenCalledWith({ path: '/Photos/2026/B', subfolders: false, view: 'browse', fileId: 4711 })
		expect(cull).not.toHaveBeenCalled()
		expect(entries).toEqual(['#/browse/Photos/2026/B?v=1'])
	})

	// spec: BROWSE-006.8
	it('opens Browse as its navigation entry does for an address without its version', async () => {
		const { api } = address('#/browse/Photos/2026/B?photo=4711')
		const browse = vi.fn(() => Promise.resolve(null))

		effectScope().run(() => useCullLocation(api, { folderSet: () => null, pageView: () => 'browse', shownFileId: () => null }, { cull: NO_CULL, browse }))
		await flushPromises()

		expect(browse).toHaveBeenCalledWith(null)
	})

	// spec: BROWSE-006.7
	it('logs a Browse restore that fails', async () => {
		const failure = new Error('gone')
		const { api } = address('#/browse/Photos/B?v=1')

		effectScope().run(() => useCullLocation(api, { folderSet: () => null, pageView: () => 'browse', shownFileId: () => null }, { cull: NO_CULL, browse: () => Promise.reject(failure) }))
		await flushPromises()

		expect(vi.mocked(logger.error)).toHaveBeenCalledWith('Could not open the folder the address names', { error: failure })
	})
})
