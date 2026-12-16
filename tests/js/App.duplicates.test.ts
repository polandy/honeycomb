// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AppNavigation from '../../src/components/AppNavigation.vue'
import DuplicatesView from '../../src/components/DuplicatesView.vue'
import { targetHash } from '../../src/logic/cull-location.ts'
import { mountApp } from './app-cull.ts'
import { group, pageOf } from './duplicates-fixtures.ts'

const RUN = { state: 'running' as const, done: 10, total: 100, phases: [{ phase: 'content' as const, done: 10, total: 100 }] }

function seams() {
	return { groups: vi.fn(async () => pageOf([group('g')])), run: vi.fn(async () => RUN), start: vi.fn(async () => RUN), stop: vi.fn(async () => ({ ...RUN, state: 'idle' as const })), dismiss: vi.fn(async (_id: string) => {}) }
}

async function openApp(hash = '') {
	const api = seams()
	const mounted = mountApp({ duplicates: api, listFolders: async () => [], location: { read: () => hash, write: () => {} } })
	await flushPromises()
	return { ...mounted, api }
}

describe('App: the Duplicates page', () => {
	// spec: DUPLICATES-004.1
	it('opens the page from the navigation in place of the cull and loads the run and the groups', async () => {
		const { wrapper, api } = await openApp()

		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'duplicates')
		await flushPromises()

		expect(wrapper.findComponent(DuplicatesView).exists()).toBe(true)
		expect(api.run).toHaveBeenCalled()
		expect(api.groups).toHaveBeenCalled()
	})

	// spec: DUPLICATES-004.1
	it('opens the page an old address asked for', async () => {
		const { wrapper } = await openApp(targetHash('duplicates'))

		expect(wrapper.findComponent(DuplicatesView).exists()).toBe(true)
	})

	// spec: DUPLICATES-004.7
	it('lists the running run as a job of the navigation', async () => {
		const { wrapper } = await openApp()
		wrapper.findComponent(AppNavigation).vm.$emit('openPage', 'duplicates')
		await flushPromises()

		const jobs = wrapper.findComponent(AppNavigation).props('jobs')!
		expect(jobs.rows.value.map(({ kind, title }) => [kind, title])).toEqual([['duplicates', 'Duplicates']])
	})

	it('closes the page with Back to the cull', async () => {
		const { wrapper } = await openApp(targetHash('duplicates'))

		await wrapper.findComponent(DuplicatesView).findAll('button').find((each) => each.text() === 'Back to the cull')!.trigger('click')

		expect(wrapper.findComponent(DuplicatesView).exists()).toBe(false)
	})
})
