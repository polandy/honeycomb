// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { MissingPage } from '../../src/hashes/hash-run.ts'

import axios from '@nextcloud/axios'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderTree from '../../src/components/FolderTree.vue'
import GridNotices from '../../src/components/GridNotices.vue'
import SimilarityView from '../../src/components/SimilarityView.vue'
import { targetHash } from '../../src/logic/cull-location.ts'
import { mountApp, openCull, SET } from './app-cull.ts'
import { pictures } from './hash-run-fakes.ts'
import { listingEntry } from './logic/listing-entries.ts'

/** Two shots a second apart, which the grid hashes while no Similarity run goes. */
const SHOTS = [listingEntry(1, '/Trip/IMG_1.JPG', { captureTime: 0 }), listingEntry(2, '/Trip/IMG_2.JPG', { captureTime: 1 })]

/** Hash-run seams whose first folder lists one photo and whose hash waits for good. */
function similarityHashes() {
	return {
		listMissing: vi.fn(async (): Promise<MissingPage> => ({ pictures: pictures(90, 90), nextCursor: null })),
		hash: vi.fn(() => new Promise<string>(() => {})),
		save: vi.fn(async () => []),
		wait: async () => {},
		workers: 1,
	}
}

/** The app with the hashes of the cull counted and the Similarity run over `hashes`. */
async function openApp(hash = '', hashes = similarityHashes()) {
	const hashImage = vi.fn(() => new Promise<string>(() => {}))
	const written: string[] = []
	const mounted = mountApp({ hashImage, similarityHashes: hashes, listFolders: async () => [], location: { read: () => hash, write: (next: string) => written.push(next) } })
	await flushPromises()
	return { ...mounted, hashImage, hashes, written }
}

/** Opens the Similarity view from the navigation, ticks /Trip and starts the run. */
async function startRun(wrapper: Awaited<ReturnType<typeof openApp>>['wrapper']) {
	wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'similarity')
	await flushPromises()
	await wrapper.findComponent(SimilarityView).findComponent(FolderTree).vm.$emit('toggle', '/Trip')
	await wrapper.findComponent(SimilarityView).findAll('button').find((each) => each.text() === 'Start')!.trigger('click')
	await flushPromises()
}

const realAdapter = axios.defaults.adapter

describe('App: the Similarity view', () => {
	// The view's server runs card asks the server; a fake transport answers no runs.
	beforeEach(() => {
		axios.defaults.adapter = async (config) => ({ data: { runs: [] }, status: 200, statusText: 'OK', headers: {}, config })
	})
	afterEach(() => {
		Object.assign(axios.defaults, { adapter: realAdapter })
	})

	// spec: SERIES-004.36
	it('opens the Similarity view an old address asked for and then forgets the address', async () => {
		const { wrapper, written } = await openApp(targetHash('similarity'))

		expect(wrapper.findComponent(SimilarityView).isVisible()).toBe(true)
		expect(written).toEqual([''])
	})

	// spec: SERIES-004.34
	it('opens the view from the navigation and keeps its run going back in the cull', async () => {
		const { wrapper, hashes } = await openApp()
		expect(wrapper.findComponent(SimilarityView).exists()).toBe(false)
		expect(wrapper.findComponent(AppNavigation).props('inAppPages')).toEqual(['similarity', 'orphaned-sidecars', 'duplicates', 'selection-folders'])

		await startRun(wrapper)
		wrapper.findComponent(SimilarityView).vm.$emit('back')
		await flushPromises()

		expect(wrapper.findComponent(SimilarityView).exists()).toBe(false)
		expect(hashes.hash).toHaveBeenCalledTimes(1)
		expect(wrapper.findComponent(AppNavigation).props('jobs')!.rows.value.map((row: { status: string }) => row.status)).toEqual(['running'])
	})

	// spec: SERIES-003.33
	it('lets the grid compare no photos while the Similarity run hashes, and says so', async () => {
		const { wrapper, hashImage } = await openApp()
		await startRun(wrapper)
		wrapper.findComponent(SimilarityView).vm.$emit('back')
		await openCull(wrapper, SET, SHOTS)

		expect(hashImage).not.toHaveBeenCalled()
		expect(wrapper.findComponent(GridNotices).props('hashesPaused')).toBe(true)
	})

	// spec: SERIES-003.33
	it('lets the grid compare its photos while no Similarity run goes', async () => {
		const { wrapper, hashImage } = await openApp()
		await openCull(wrapper, SET, SHOTS)

		expect(hashImage).toHaveBeenCalled()
		expect(wrapper.findComponent(GridNotices).props('hashesPaused')).toBe(false)
	})
})
