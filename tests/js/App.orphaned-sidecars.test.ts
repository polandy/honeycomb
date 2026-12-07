// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { OrphanedSidecarAnswer } from '../../src/logic/orphaned-sidecars.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import FolderTree from '../../src/components/FolderTree.vue'
import OrphanedSidecarsView from '../../src/components/OrphanedSidecarsView.vue'
import SimilarityView from '../../src/components/SimilarityView.vue'
import { targetHash } from '../../src/logic/cull-location.ts'
import { mountApp } from './app-cull.ts'

const sidecar = (fileId: number) => ({ fileId, etag: `etag-${fileId}`, path: `/Trip/s${fileId}.xmp`, size: 10 })

/** Seams whose scan lists two orphans and whose trash never answers. */
function orphanedSeams() {
	return {
		scan: vi.fn(async () => ({ sidecars: [sidecar(1), sidecar(2)], nextCursor: null })),
		trash: vi.fn(() => new Promise<OrphanedSidecarAnswer[]>(() => {})),
		wait: async () => {},
		now: () => 0,
	}
}

async function openApp(hash = '', seams = orphanedSeams()) {
	const written: string[] = []
	const mounted = mountApp({ orphanedSidecars: seams, listFolders: async () => [], location: { read: () => hash, write: (next: string) => written.push(next) } })
	await flushPromises()
	return { ...mounted, seams, written }
}

const button = (wrapper: Awaited<ReturnType<typeof openApp>>['wrapper'], label: string) => wrapper.findComponent(OrphanedSidecarsView).findAll('button').find((each) => each.text() === label)!

/** Opens the view from the navigation, ticks /Trip, scans and starts the move. */
async function startMove(wrapper: Awaited<ReturnType<typeof openApp>>['wrapper']) {
	wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'orphaned-sidecars')
	await flushPromises()
	await wrapper.findComponent(OrphanedSidecarsView).findComponent(FolderTree).vm.$emit('toggle', '/Trip')
	await button(wrapper, 'Find orphaned sidecars').trigger('click')
	await flushPromises()
	await button(wrapper, 'Move 2 sidecars to trash').trigger('click')
	await flushPromises()
}

describe('App: the Orphaned sidecars view', () => {
	// spec: XMP-009.19
	it('opens the view an old address asked for and then forgets the address', async () => {
		const { wrapper, written } = await openApp(targetHash('orphaned-sidecars'))

		expect(wrapper.findComponent(OrphanedSidecarsView).isVisible()).toBe(true)
		expect(written).toEqual([''])
	})

	// spec: XMP-009.19
	it('opens the view from the navigation, which lists it as an in-app page', async () => {
		const { wrapper } = await openApp()
		expect(wrapper.findComponent(OrphanedSidecarsView).exists()).toBe(false)

		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'orphaned-sidecars')
		await flushPromises()

		expect(wrapper.findComponent(OrphanedSidecarsView).isVisible()).toBe(true)
		expect(wrapper.findComponent(SimilarityView).exists()).toBe(false)
	})

	// spec: XMP-009.20
	it('keeps the trash running as a background job when the view closes, and the job opens the view again', async () => {
		const { wrapper, seams } = await openApp()
		await startMove(wrapper)

		wrapper.findComponent(OrphanedSidecarsView).vm.$emit('back')
		await flushPromises()

		expect(wrapper.findComponent(OrphanedSidecarsView).exists()).toBe(false)
		expect(seams.trash).toHaveBeenCalledTimes(1)
		const rows = wrapper.findComponent(AppNavigation).props('jobs')!.rows.value
		expect(rows).toMatchObject([{ kind: 'orphaned-sidecars', title: 'Moving to trash', status: 'running', done: 0, total: 2 }])
		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'orphaned-sidecars')
		await flushPromises()
		expect(wrapper.findComponent(OrphanedSidecarsView).text()).toContain('0 of 2 sidecars moved')
	})

	// spec: XMP-009.21
	it('shows one view at a time: opening Similarity closes Orphaned sidecars', async () => {
		const { wrapper } = await openApp()
		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'orphaned-sidecars')
		await flushPromises()

		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'similarity')
		await flushPromises()

		expect(wrapper.findComponent(OrphanedSidecarsView).exists()).toBe(false)
		expect(wrapper.findComponent(SimilarityView).exists()).toBe(true)
	})
})
