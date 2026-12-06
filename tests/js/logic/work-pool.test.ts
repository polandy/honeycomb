// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PoolWork } from '../../../src/logic/work-pool.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { runPool } from '../../../src/logic/work-pool.ts'
import { deferred } from '../hash-run-fakes.ts'

/** A pool over `items` whose runs the test settles, counting the runs in flight and recording what it delivered. */
function setUp(items: number[], overrides: Partial<PoolWork<number, string>> = {}) {
	const runs: { item: number, resolve: (result: string) => void, reject: (error: unknown) => void }[] = []
	const done: [number, string][] = []
	const failed: [number, unknown][] = []
	const counter = { inFlight: 0, most: 0 }
	let cancelled = false
	let finished = false
	const work: PoolWork<number, string> = {
		next: () => items.shift(),
		run: (item) => {
			counter.inFlight += 1
			counter.most = Math.max(counter.most, counter.inFlight)
			const settle = deferred<string>()
			runs.push({ item, resolve: settle.resolve, reject: settle.reject })
			return settle.promise.finally(() => {
				counter.inFlight -= 1
			})
		},
		done: (item, result) => done.push([item, result]),
		failed: (item, error) => failed.push([item, error]),
		cancelled: () => cancelled,
		...overrides,
	}
	return {
		items,
		runs,
		done,
		failed,
		counter,
		cancel: () => {
			cancelled = true
		},
		finished: () => finished,
		start: (limit: number) => runPool(work, limit).then(() => {
			finished = true
		}),
	}
}

describe('runPool', () => {
	// spec: SERIES-003.32
	it('never runs more than the limit at once and delivers every result, settled in any order', async () => {
		const pool = setUp([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
		const running = pool.start(3)
		expect(pool.runs.map((run) => run.item)).toEqual([1, 2, 3])

		for (const order of [[2, 0, 1], [1], [0, 2], [2, 1, 0], [0]]) {
			const open = pool.runs.filter((run) => !pool.done.some(([item]) => item === run.item))
			order.forEach((index) => open[index]!.resolve(`r${open[index]!.item}`))
			await flushPromises()
		}
		await running

		expect(pool.counter.most).toBe(3)
		expect(pool.done.map(([item]) => item).toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
		expect(pool.done).toContainEqual([7, 'r7'])
		expect(pool.finished()).toBe(true)
	})

	// spec: SERIES-003.32
	it('runs fewer items than the limit all at once and finishes', async () => {
		const pool = setUp([1, 2])
		const running = pool.start(4)
		expect(pool.runs.map((run) => run.item)).toEqual([1, 2])

		pool.runs[1]!.resolve('b')
		pool.runs[0]!.resolve('a')
		await running

		expect(pool.done).toEqual([[2, 'b'], [1, 'a']])
	})

	it('finishes at once without items', async () => {
		const pool = setUp([])
		await pool.start(4)

		expect(pool.runs).toEqual([])
		expect(pool.finished()).toBe(true)
	})

	it('runs one at a time for a limit below one', async () => {
		const pool = setUp([1, 2])
		const running = pool.start(0)
		expect(pool.runs).toHaveLength(1)

		pool.runs[0]!.resolve('a')
		await flushPromises()
		pool.runs[1]!.resolve('b')
		await running

		expect(pool.counter.most).toBe(1)
	})

	// spec: SERIES-003.32
	it('reports a failed run and goes on with the rest', async () => {
		const pool = setUp([1, 2, 3])
		const running = pool.start(2)
		const error = new Error('decode failed')
		pool.runs[0]!.reject(error)
		await flushPromises()
		pool.runs[1]!.resolve('b')
		pool.runs[2]!.resolve('c')
		await running

		expect(pool.failed).toEqual([[1, error]])
		expect(pool.done).toEqual([[2, 'b'], [3, 'c']])
	})

	it('reports a run that throws before it returns a promise', async () => {
		const error = new Error('no worker')
		const pool = setUp([1], { run: () => {
			throw error
		} })
		await pool.start(2)

		expect(pool.failed).toEqual([[1, error]])
	})

	it('hands out items added while it runs', async () => {
		const pool = setUp([1])
		const running = pool.start(2)
		pool.items.push(2, 3)
		pool.runs[0]!.resolve('a')
		await flushPromises()

		expect(pool.runs.map((run) => run.item)).toEqual([1, 2, 3])
		pool.runs[1]!.resolve('b')
		pool.runs[2]!.resolve('c')
		await running
		expect(pool.done.map(([item]) => item)).toEqual([1, 2, 3])
	})

	// spec: SERIES-003.32
	it('hands out nothing more once cancelled and ignores the results still running', async () => {
		const pool = setUp([1, 2, 3, 4, 5, 6])
		const running = pool.start(4)
		pool.cancel()
		pool.runs[0]!.resolve('a')
		pool.runs[1]!.reject(new Error('late'))
		pool.runs[2]!.resolve('c')
		pool.runs[3]!.resolve('d')
		await running

		expect(pool.runs).toHaveLength(4)
		expect(pool.done).toEqual([])
		expect(pool.failed).toEqual([])
		expect(pool.items).toEqual([5, 6])
	})

	it('rejects with the error a delivery throws, once the runs in flight settle', async () => {
		const error = new Error('store failed')
		const pool = setUp([1, 2], { done: (item) => {
			if (item === 1) {
				throw error
			}
		} })
		const running = pool.start(2)
		pool.runs[0]!.resolve('a')
		await flushPromises()
		expect(pool.finished()).toBe(false)

		pool.runs[1]!.resolve('b')
		await expect(running).rejects.toBe(error)
	})
})
