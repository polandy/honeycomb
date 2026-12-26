// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { ServerHashRun } from '../../../src/logic/server-hash-runs.ts'

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SimilarityServerRuns from '../../../src/components/SimilarityServerRuns.vue'
import { SERVER_RUNS_POLL_MS } from '../../../src/logic/server-hash-runs.ts'
import { mountTooltip } from './mount-tooltip.ts'

const run = (path: string, fields: Partial<ServerHashRun> = {}): ServerHashRun => ({ path, status: 'pending', found: 0, hashed: 0, failed: 0, listed: false, reason: null, failedPaths: [], updatedAt: 0, ...fields })

/** A scheduler the test fires by hand, so no timer decides when the card asks again. */
function scheduler() {
	const pending: { fire: () => void, ms: number, cancelled: boolean }[] = []
	const schedule = (fire: () => void, ms: number) => {
		const entry = { fire, ms, cancelled: false }
		pending.push(entry)
		return () => {
			entry.cancelled = true
		}
	}
	const live = () => pending.filter((entry) => !entry.cancelled)
	const fireNext = async () => {
		const entry = live()[0]!
		entry.cancelled = true
		entry.fire()
		await flushPromises()
	}
	return { schedule, live, fireNext }
}

function mountCard(api: { list: () => Promise<ServerHashRun[]>, queue: (paths: readonly string[]) => Promise<ServerHashRun[]> }, chosen: readonly string[] = ['/Photos']) {
	const timer = scheduler()
	const wrapper = mount(SimilarityServerRuns, { props: { chosen, api, schedule: timer.schedule }, attachTo: document.body })
	return { wrapper, timer }
}

const rows = (wrapper: ReturnType<typeof mount>) => wrapper.findAll('[data-server-run]').map((row) => row.findAll('span').slice(0, 2).map((span) => span.text()).join(' '))

enableAutoUnmount(afterEach)

describe('SimilarityServerRuns', () => {
	// spec: SERIES-011.13
	it('shows a row per run with its state in words', async () => {
		const runs = [
			run('/A', { status: 'pending' }),
			run('/B', { status: 'running', hashed: 4, failed: 1, found: 10, listed: true }),
			run('/C', { status: 'done', hashed: 8, failed: 2, found: 10, listed: true }),
			run('/D', { status: 'failed', reason: 'folder-not-found' }),
		]
		const { wrapper } = mountCard({ list: vi.fn(async () => runs), queue: vi.fn() })
		await flushPromises()

		expect(wrapper.text()).toContain('On the server')
		expect(rows(wrapper)).toEqual([
			'/A Waiting',
			'/B Hashing 5 of 10 photos…',
			'/C Hashed 8 photos · 2 cannot be compared',
			'/D Failed: the folder no longer exists.',
		])
		expect(wrapper.findAll('[data-server-run] progress, [data-server-run] [role="progressbar"]').length).toBeGreaterThan(0)
	})

	// spec: SERIES-011.14
	it('queues the chosen folders and asks again every 10 s until every run ended', async () => {
		const list = vi.fn()
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([run('/Photos', { status: 'running', hashed: 100, found: 300 })])
			.mockResolvedValueOnce([run('/Photos', { status: 'done', hashed: 300, found: 300, listed: true })])
		const queue = vi.fn(async (paths: readonly string[]) => paths.map((path) => run(path)))
		const { wrapper, timer } = mountCard({ list, queue }, ['/Photos', '/Family'])
		await flushPromises()
		expect(timer.live()).toEqual([])

		await wrapper.get('[data-run-on-server]').trigger('click')
		await flushPromises()

		expect(queue).toHaveBeenCalledWith(['/Photos', '/Family'])
		expect(rows(wrapper)).toEqual(['/Photos Waiting', '/Family Waiting'])
		expect(timer.live().map((entry) => entry.ms)).toEqual([SERVER_RUNS_POLL_MS])
		expect(SERVER_RUNS_POLL_MS).toBe(10_000)

		await timer.fireNext()
		expect(rows(wrapper)).toEqual(['/Photos Hashing… 100 done, 300 found so far'])
		expect(timer.live()).toHaveLength(1)

		await timer.fireNext()
		expect(rows(wrapper)).toEqual(['/Photos Hashed 300 photos'])
		expect(timer.live()).toEqual([])
		expect(list).toHaveBeenCalledTimes(3)
	})

	// spec: SERIES-011.14
	it('offers no run while no folder is chosen', async () => {
		mountTooltip()
		const queue = vi.fn()
		const { wrapper } = mountCard({ list: vi.fn(async () => []), queue }, [])
		await flushPromises()

		const button = wrapper.get('[data-run-on-server]')
		expect(button.attributes('aria-disabled')).toBe('true')
		await button.trigger('click')
		expect(queue).not.toHaveBeenCalled()
	})

	// spec: SERIES-011.14
	it('says so when the run cannot be queued, and keeps the rows', async () => {
		const queue = vi.fn(async () => {
			throw new Error('offline')
		})
		const { wrapper, timer } = mountCard({ list: vi.fn(async () => [run('/Photos', { status: 'done', hashed: 3, found: 3, listed: true })]), queue })
		await flushPromises()

		await wrapper.get('[data-run-on-server]').trigger('click')
		await flushPromises()

		expect(rows(wrapper)).toEqual(['/Photos Hashed 3 photos'])
		expect(wrapper.text()).toContain('Could not start the run on the server. Try again.')
		expect(timer.live()).toEqual([])
	})

	// spec: SERIES-011.15
	it('keeps the rows when asking again fails and says so', async () => {
		const list = vi.fn()
			.mockResolvedValueOnce([run('/Photos', { status: 'running', hashed: 1, found: 5 })])
			.mockRejectedValueOnce(new Error('offline'))
		const { wrapper, timer } = mountCard({ list, queue: vi.fn() })
		await flushPromises()

		await timer.fireNext()

		expect(rows(wrapper)).toEqual(['/Photos Hashing… 1 done, 5 found so far'])
		expect(wrapper.text()).toContain('Could not load the server runs.')
		expect(timer.live()).toHaveLength(1)
	})

	// spec: SERIES-011.14
	it('asks again on the browser timer when it is mounted without a schedule', async () => {
		vi.useFakeTimers()
		try {
			const list = vi.fn(async () => [run('/Photos', { status: 'running' })])
			mount(SimilarityServerRuns, { props: { chosen: [], api: { list, queue: vi.fn() } } })
			await vi.advanceTimersByTimeAsync(0)
			expect(list).toHaveBeenCalledTimes(1)

			await vi.advanceTimersByTimeAsync(SERVER_RUNS_POLL_MS)

			expect(list).toHaveBeenCalledTimes(2)
		} finally {
			vi.useRealTimers()
		}
	})

	it('stops asking once the card is gone', async () => {
		const { wrapper, timer } = mountCard({ list: vi.fn(async () => [run('/Photos', { status: 'running' })]), queue: vi.fn() })
		await flushPromises()
		expect(timer.live()).toHaveLength(1)

		wrapper.unmount()

		expect(timer.live()).toEqual([])
	})
})

describe('SimilarityServerRuns result', () => {
	// spec: SERIES-011.19
	it('shows coverage, the failed photo paths and the link to the cull', async () => {
		const runs = [run('/A', { status: 'done', hashed: 0, failed: 2, found: 2, listed: true, failedPaths: ['/A/x.jpg', '/A/y.jpg'] })]
		const { wrapper } = mountCard({ list: vi.fn(async () => runs), queue: vi.fn() })
		await flushPromises()

		const row = wrapper.find('[data-server-run]')
		expect(row.text()).toContain('None of the 2 photos can be compared')
		expect(row.text()).not.toContain('Nothing new')
		expect(row.find('[data-server-run-coverage]').exists()).toBe(false)
		const failed = row.find('details')
		expect(failed.find('summary').text()).toBe('2 photos could not be compared')
		expect(failed.findAll('li').map((li) => li.text())).toEqual(['/A/x.jpg', '/A/y.jpg'])
		const link = wrapper.find('[data-series-in-cull] a')
		expect(link.text()).toBe('Series show in the cull')
		expect(link.attributes('href')).toContain('/apps/honeycomb/')
	})

	// spec: SERIES-011.19
	it('shows neither coverage, failures nor the link for a run that failed nothing and hashed nothing yet', async () => {
		const runs = [run('/A', { status: 'pending' })]
		const { wrapper } = mountCard({ list: vi.fn(async () => runs), queue: vi.fn() })
		await flushPromises()

		expect(wrapper.find('[data-server-run-coverage]').exists()).toBe(false)
		expect(wrapper.find('details').exists()).toBe(false)
		expect(wrapper.find('[data-series-in-cull]').exists()).toBe(false)
	})
})
