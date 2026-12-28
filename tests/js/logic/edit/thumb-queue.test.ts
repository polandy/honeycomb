// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { createThumbQueue } from '../../../../src/logic/edit/thumb-queue.ts'

/** A queue whose slots and renders the test runs by hand. */
function queueOf() {
	const slots: (() => void)[] = []
	const started: string[] = []
	const ends = new Map<string, { resolve: (thumb: string) => void, reject: (error: Error) => void }>()
	const queue = createThumbQueue((job: string) => new Promise<string>((resolve, reject) => {
		started.push(job)
		ends.set(job, { resolve, reject })
	}), (run) => slots.push(run))
	/** Runs the slots asked for so far and tells how many there were. */
	const frame = () => {
		const due = slots.splice(0)
		due.forEach((run) => run())
		return due.length
	}
	const end = async (job: string) => {
		ends.get(job)!.resolve(`thumb of ${job}`)
		await new Promise(process.nextTick)
	}
	return { queue, started, ends, frame, end }
}

describe('the queue of edited thumbnails', () => {
	// spec: EDIT-007.14
	it('renders the visible ones first, one per frame slot, each once the one before is done', async () => {
		const { queue, started, frame, end } = queueOf()
		const results = [queue.request('far', 'far', false), queue.request('a', 'a', true), queue.request('b', 'b', true)]
		expect(started).toEqual([])

		expect(frame()).toBe(1)
		expect(started).toEqual(['a'])
		expect(frame()).toBe(0)
		await end('a')
		expect(started).toEqual(['a'])
		frame()
		await end('b')
		frame()
		await end('far')

		expect(started).toEqual(['a', 'b', 'far'])
		expect(await Promise.all(results)).toEqual(['thumb of far', 'thumb of a', 'thumb of b'])
	})

	// spec: EDIT-007.14
	it('never renders one that was cancelled while it waited', async () => {
		const { queue, started, frame, end } = queueOf()
		const gone = queue.request('gone', 'gone', true)
		const kept = queue.request('kept', 'kept', false)

		queue.cancel('gone')
		frame()
		await end('kept')

		expect(await gone).toBeNull()
		expect(await kept).toBe('thumb of kept')
		expect(started).toEqual(['kept'])
	})

	it('asks for no more slots once every waiting one is cancelled, and takes the next request', async () => {
		const { queue, started, frame, end } = queueOf()
		void queue.request('gone', 'gone', true)
		queue.cancel('gone')
		expect(frame()).toBe(1)
		expect([frame(), started]).toEqual([0, []])

		void queue.request('next', 'next', true)
		frame()
		await end('next')
		expect(started).toEqual(['next'])
	})

	// spec: EDIT-007.14
	it('renders a key once however often it is asked for, and goes by the last visibility', async () => {
		const { queue, started, frame, end } = queueOf()
		const first = queue.request('a', 'a', false)
		void queue.request('b', 'b', false)
		void queue.request('c', 'c', true)
		const again = queue.request('b', 'b', true)
		void queue.request('c', 'c', false)
		frame()
		expect(started).toEqual(['b'])
		const running = queue.request('b', 'b', true)
		await end('b')
		frame()
		await end('a')

		expect(await Promise.all([first, again, running])).toEqual(['thumb of a', 'thumb of b', 'thumb of b'])
		expect(started).toEqual(['b', 'a'])
	})

	it('rejects only the request whose render failed, and renders the next one', async () => {
		const { queue, frame, ends, end } = queueOf()
		const broken = queue.request('broken', 'broken', true)
		const next = queue.request('next', 'next', true)
		frame()
		ends.get('broken')!.reject(new Error('lost'))

		await expect(broken).rejects.toThrow('lost')
		frame()
		await end('next')
		expect(await next).toBe('thumb of next')
	})

	it('is settled while nothing waits, else once the last render is done', async () => {
		const { queue, frame, end } = queueOf()
		await queue.settled()
		const order: string[] = []
		void queue.request('a', 'a', true).then(() => order.push('rendered'))
		const settled = queue.settled().then(() => order.push('settled'))

		frame()
		await end('a')
		await settled

		expect(order).toEqual(['rendered', 'settled'])
	})
})
