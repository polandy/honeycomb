// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../../src/logic/server-hash-runs.ts'

import { describe, expect, it } from 'vitest'
import { COMPARE_PHASE, useLookalikeCompare } from '../../src/loupe/use-lookalike-compare.ts'

const run = (path: string, status: ServerHashRun['status']): ServerHashRun => ({ path, status, found: 1, hashed: 0, failed: 0, listed: false, reason: null, failedPaths: [], updatedAt: 1 })

/** A fake server and a clock that runs the scheduled poll on `tick`. */
function fixture(options: { queueFails?: boolean, listFails?: boolean } = {}) {
	const queued: string[][] = []
	const listed: string[] = []
	let status: ServerHashRun['status'] = 'pending'
	let refreshes = 0
	let next: (() => void) | null = null
	let release: () => void = () => {}
	const compare = useLookalikeCompare({
		queue: async (paths) => {
			if (options.queueFails === true) {
				throw new Error('refused')
			}
			queued.push([...paths])
			return paths.map((path) => run(path, 'pending'))
		},
		list: async () => {
			listed.push(status)
			if (options.listFails === true && listed.length === 1) {
				throw new Error('offline')
			}
			return [run('/Photos/a', status), run('/Other', 'running')]
		},
		schedule: (task) => {
			next = task
			return () => void (next = null)
		},
		refresh: () => void (refreshes += 1),
	})
	return {
		compare,
		queued,
		refreshes: () => refreshes,
		pending: () => next !== null,
		tick: async (to: ServerHashRun['status'] = status) => {
			status = to
			const task = next
			next = null
			task?.()
			await new Promise<void>((resolve) => {
				release = resolve
				queueMicrotask(() => queueMicrotask(() => queueMicrotask(resolve)))
			})
			release()
		},
	}
}

describe('the group view queues the server hash run', () => {
	// spec: LOUPE-005.26
	it('queues the folders, polls while they wait or run, then refreshes the group once', async () => {
		const { compare, queued, refreshes, pending, tick } = fixture()

		await compare.start(['/Photos/a'])

		expect(queued).toEqual([['/Photos/a']])
		expect(compare.phase.value).toBe(COMPARE_PHASE.RUNNING)
		expect(pending()).toBe(true)
		await tick('running')
		expect(compare.phase.value).toBe(COMPARE_PHASE.RUNNING)
		expect(refreshes()).toBe(0)
		await tick('done')
		expect(compare.phase.value).toBe(COMPARE_PHASE.IDLE)
		expect(refreshes()).toBe(1)
		expect(pending()).toBe(false)
	})

	// spec: LOUPE-005.26
	it('queues at most 20 folders a request and ignores a second start while it runs', async () => {
		const { compare, queued } = fixture()
		const folders = Array.from({ length: 45 }, (_, at) => `/Photos/${at}`)

		await compare.start(folders)
		await compare.start(folders)

		expect(queued.map((paths) => paths.length)).toEqual([20, 20, 5])
	})

	// spec: LOUPE-005.26
	it('goes on polling after a failed list and ignores another folder that runs', async () => {
		const { compare, refreshes, tick } = fixture({ listFails: true })

		await compare.start(['/Photos/a'])
		await tick('done')
		expect(compare.phase.value).toBe(COMPARE_PHASE.RUNNING)
		expect(refreshes()).toBe(0)
		await tick('done')

		expect(compare.phase.value).toBe(COMPARE_PHASE.IDLE)
		expect(refreshes()).toBe(1)
	})

	// spec: LOUPE-005.27
	it('says so when the queue fails, queues nothing more and can be tried again', async () => {
		const { compare, refreshes, pending } = fixture({ queueFails: true })

		await compare.start(['/Photos/a'])

		expect(compare.phase.value).toBe(COMPARE_PHASE.FAILED)
		expect(pending()).toBe(false)
		expect(refreshes()).toBe(0)
		await compare.start(['/Photos/a'])
		expect(compare.phase.value).toBe(COMPARE_PHASE.FAILED)
	})

	// spec: LOUPE-005.26
	it('stops polling on stop and refreshes nothing', async () => {
		const { compare, refreshes, pending } = fixture()

		await compare.start(['/Photos/a'])
		compare.stop()

		expect(pending()).toBe(false)
		expect(compare.phase.value).toBe(COMPARE_PHASE.IDLE)
		expect(refreshes()).toBe(0)
	})
})
