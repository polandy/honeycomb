import type { DeleteRun, DeleteRunHooks } from '../../../src/logic/delete-queue-run.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue, QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { TrashRequestFile, TrashResponseFile } from '../../../src/logic/trash-report.ts'

import { describe, expect, it, vi } from 'vitest'
import { createDeleteRun } from '../../../src/logic/delete-queue-run.ts'
import { createQueue, queueProgress } from '../../../src/logic/delete-queue.ts'
import { RateLimitedError } from '../../../src/logic/retry-after.ts'
import { RequestTimeoutError } from '../../../src/logic/timed-request.ts'

type Chunk = readonly (readonly TrashRequestFile[])[]

/** Pictures with ids 1..count, one file each, in folder A. */
function pictures(count: number, from = 1): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => ({ id: from + index, folder: 'A', files: [{ fileId: from + index, etag: `e${from + index}` }], bytes: 100 }))
}

/** Every file of the chunk with `results[fileId]`, trashed by default. */
function answer(chunk: Chunk, results: Record<number, string> = {}): TrashResponseFile[][] {
	return chunk.map((files) => files.map(({ fileId }) => ({ fileId, result: results[fileId] ?? 'trashed' })))
}

/** The ids of the files of each sent chunk. */
function sentIds(send: { mock: { calls: [Chunk][] } }): number[][] {
	return send.mock.calls.map(([chunk]) => chunk.flat().map(({ fileId }) => fileId))
}

/** Hooks with a trash endpoint that trashes everything, an immediate wait and a clock that moves 100 ms a call. */
function hooks(overrides: Partial<DeleteRunHooks> = {}) {
	let clock = 0
	return {
		send: vi.fn(async (chunk: Chunk) => answer(chunk)),
		wait: vi.fn(async (_seconds: number) => {}),
		now: () => (clock += 100),
		changed: vi.fn((_queue: DeleteQueue) => {}),
		waiting: vi.fn((_seconds: number | null) => {}),
		...overrides,
	}
}

describe('createDeleteRun', () => {
	it('sends every picture exactly once, one request at a time, and ends done', async () => {
		let inFlight = 0
		let most = 0
		const send = vi.fn(async (chunk: Chunk) => {
			most = Math.max(most, ++inFlight)
			await Promise.resolve()
			inFlight--
			return answer(chunk)
		})
		const run = createDeleteRun(createQueue('run-1', pictures(25)), hooks({ send }))

		const outcome = await run.run()

		expect(most).toBe(1)
		expect(sentIds(send).map((ids) => ids.length)).toEqual([1, 2, 4, 8, 10])
		expect(sentIds(send).flat().sort((a, b) => a - b)).toEqual(pictures(25).map(({ id }) => id))
		expect(outcome).toMatchObject({ end: 'done', error: null })
		expect(queueProgress(outcome.queue)).toMatchObject({ moved: 25, done: 25 })
	})

	it('tells every change of the queue', async () => {
		const changed = vi.fn((_queue: DeleteQueue) => {})
		const run = createDeleteRun(createQueue('run-1', pictures(1)), hooks({ changed }))

		await run.run()

		expect(changed.mock.calls.map(([queue]) => queue.entries[0]!.state)).toEqual(['sent', 'moved'])
	})

	it('waits on a 429 and sends the same chunk again, nothing counted meanwhile', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk)).mockRejectedValueOnce(new RateLimitedError(60)).mockRejectedValueOnce(new RateLimitedError(600))
		const wait = vi.fn(async (_seconds: number) => {})
		const waiting = vi.fn((_seconds: number | null) => {})
		const changed = vi.fn((_queue: DeleteQueue) => {})
		const outcome = await createDeleteRun(createQueue('run-1', pictures(2)), hooks({ send, wait, waiting, changed })).run()

		expect(sentIds(send)).toEqual([[1], [1], [1], [2]])
		expect(wait.mock.calls).toEqual([[60], [60]])
		expect(waiting.mock.calls).toEqual([[60], [null], [60], [null]])
		expect(changed.mock.calls.slice(0, 2).map(([queue]) => queue.entries[0]!.state)).toEqual(['sent', 'moved'])
		expect(outcome.end).toBe('done')
	})

	it('fails a chunk on the third 429 in a row and sends the next', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk)).mockRejectedValueOnce(new RateLimitedError(5)).mockRejectedValueOnce(new RateLimitedError(5)).mockRejectedValueOnce(new RateLimitedError(5))
		const outcome = await createDeleteRun(createQueue('run-1', pictures(2)), hooks({ send })).run()

		expect(sentIds(send)).toEqual([[1], [1], [1], [2]])
		expect(outcome.queue.entries.map(({ state, reason }) => [state, reason])).toEqual([['failed', 'failed'], ['moved', null]])
		expect(outcome.end).toBe('partial')
	})

	it('fails a chunk without an answer in time as no answer and goes on', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk)).mockRejectedValueOnce(new RequestTimeoutError(90_000))
		const outcome = await createDeleteRun(createQueue('run-1', pictures(3)), hooks({ send })).run()

		expect(outcome.queue.entries.map(({ reason }) => reason)).toEqual(['noAnswer', null, null])
		expect(outcome).toMatchObject({ end: 'partial', error: null })
	})

	it('sends no further chunk after 3 failed requests in a row; the rest is not sent', async () => {
		const error = new Error('offline')
		const send = vi.fn(async (chunk: Chunk) => answer(chunk)).mockRejectedValueOnce(new Error('5xx')).mockResolvedValueOnce([[{ fileId: 2, result: 'trashed' }], [{ fileId: 3, result: 'trashed' }]]).mockRejectedValueOnce(new Error('5xx')).mockRejectedValueOnce(new Error('5xx')).mockRejectedValueOnce(error)
		const outcome = await createDeleteRun(createQueue('run-1', pictures(30)), hooks({ send })).run()

		expect(send).toHaveBeenCalledTimes(5)
		expect(outcome.error).toBe(error)
		expect(outcome.end).toBe('partial')
		expect(queueProgress(outcome.queue)).toMatchObject({ moved: 2, failed: 28 })
		expect(outcome.queue.entries.at(-1)).toMatchObject({ state: 'failed', reason: 'notSent' })
	})

	it('ends failed at once on an error that ends the run, nothing more sent', async () => {
		const error = new Error('403 protected')
		const send = vi.fn(async (chunk: Chunk) => answer(chunk)).mockRejectedValueOnce(error)
		const outcome = await createDeleteRun(createQueue('run-1', pictures(3)), hooks({ send, ends: (e) => e === error })).run()

		expect(send).toHaveBeenCalledTimes(1)
		expect(outcome).toMatchObject({ end: 'failed', error })
		expect(outcome.queue.entries.map(({ reason }) => reason)).toEqual(['failed', 'notSent', 'notSent'])
	})

	it('sends no new request after Stop, the one in flight finishes', async () => {
		let release = () => {}
		const send = vi.fn((chunk: Chunk) => new Promise<TrashResponseFile[][]>((resolve) => {
			release = () => resolve(answer(chunk))
		}))
		const run = createDeleteRun(createQueue('run-1', pictures(5)), hooks({ send }))
		const running = run.run()
		await Promise.resolve()

		run.stop()
		release()
		const outcome = await running

		expect(send).toHaveBeenCalledTimes(1)
		expect(outcome.end).toBe('stopped')
		expect(queueProgress(outcome.queue)).toMatchObject({ moved: 1, total: 5 })
	})

	it('ends a 429 wait on Stop and counts the chunk as not moved', async () => {
		const send = vi.fn(async (_chunk: Chunk): Promise<TrashResponseFile[][]> => {
			throw new RateLimitedError(60)
		})
		let entered = () => {}
		const waitStarted = new Promise<void>((resolve) => {
			entered = resolve
		})
		const wait = vi.fn((_seconds: number) => {
			entered()
			return new Promise<void>(() => {})
		})
		const h = hooks({ send, wait })
		const run = createDeleteRun(createQueue('run-1', pictures(2)), h)
		const running = run.run()
		await waitStarted

		run.stop()
		const outcome = await running

		expect(send).toHaveBeenCalledTimes(1)
		expect(outcome.end).toBe('stopped')
		expect(outcome.queue.entries.map(({ state }) => state)).toEqual(['queued', 'queued'])
	})

	it('takes a picture appended while running and leaves out a kept one', async () => {
		let run: DeleteRun | null = null
		const send = vi.fn(async (chunk: Chunk) => {
			if (send.mock.calls.length === 1) {
				run!.append(pictures(3, 2))
				run!.keep([3])
			}
			return answer(chunk)
		})
		run = createDeleteRun(createQueue('run-1', pictures(1)), hooks({ send }))

		const outcome = await run.run()

		expect(sentIds(send)).toEqual([[1], [2, 4]])
		expect(outcome.queue.entries.map(({ picture }) => picture.id)).toEqual([1, 2, 4])
		expect(run.queue()).toBe(outcome.queue)
	})

	it('returns the same promise while running and runs again after an append to an ended queue', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk))
		const run = createDeleteRun(createQueue('run-1', pictures(1)), hooks({ send }))

		const first = run.run()
		expect(run.run()).toBe(first)
		await first
		run.append(pictures(1, 2))
		const second = await run.run()

		expect(sentIds(send)).toEqual([[1], [2]])
		expect(second.end).toBe('done')
	})

	it('tries again only the failed pictures with their fresh listing', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk, send.mock.calls.length === 2 ? { 2: 'locked' } : {}))
		const run = createDeleteRun(createQueue('run-1', pictures(3)), hooks({ send }))
		const first = await run.run()
		expect(first.end).toBe('partial')

		run.retry([{ ...pictures(1, 2)[0]!, files: [{ fileId: 2, etag: 'fresh' }] }])
		const second = await run.run()

		expect(send.mock.calls.at(-1)![0]).toEqual([[{ fileId: 2, etag: 'fresh' }]])
		expect(second.end).toBe('done')
	})

	it('asks before deleting the unkept files for good and sends them marked permanent on yes', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk, send.mock.calls.length === 1 ? { 1: 'noTrashBin' } : {}))
		const confirmPermanent = vi.fn(async (_fileIds: readonly number[]) => true)
		const outcome = await createDeleteRun(createQueue('run-1', pictures(1)), hooks({ send, confirmPermanent })).run()

		expect(confirmPermanent).toHaveBeenCalledWith([1])
		expect(send.mock.calls[1]![0]).toEqual([[{ fileId: 1, etag: 'e1', permanent: true }]])
		expect(outcome.end).toBe('done')
	})

	it('leaves the unkept files in place on no, and without a question', async () => {
		const send = vi.fn(async (chunk: Chunk) => answer(chunk, { 1: 'tooLarge' }))
		const declined = await createDeleteRun(createQueue('run-1', pictures(1)), hooks({ send, confirmPermanent: async () => false })).run()
		const unasked = await createDeleteRun(createQueue('run-1', pictures(1)), hooks({ send })).run()

		expect(send).toHaveBeenCalledTimes(2)
		expect(declined.queue.entries[0]!.state).toBe('unkept')
		expect(unasked.queue.entries[0]!.state).toBe('unkept')
	})
})
