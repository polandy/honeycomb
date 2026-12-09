// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue, QueuedPicture } from '../../../src/logic/delete-queue.ts'
import type { TrashResponseFile } from '../../../src/logic/trash-report.ts'

import { describe, expect, it } from 'vitest'
import {
	answerChunk,
	appendPictures,
	createQueue,
	DELETE_QUEUE_LIMITS,
	deletePermanently,
	endRest,
	failChunk,
	failedPictures,
	isQueueRunning,
	keepPictures,
	markSent,
	nextChunk,
	queueEnd,
	queueProgress,
	remainingMs,
	requeueChunk,
	retryFailed,
	stopQueue,
} from '../../../src/logic/delete-queue.ts'

/** A picture of `files` files with ids from `id` on, in `folder`, 100 bytes a file. */
function picture(id: number, folder = 'A', files = 1): QueuedPicture {
	return { id, folder, files: Array.from({ length: files }, (_, index) => ({ fileId: id + index, etag: `e${id + index}` })), bytes: files * 100 }
}

/** Pictures with ids 1..count, one file each. */
function pictures(count: number, folder = 'A'): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => picture(index + 1, folder))
}

/** The answer of the server: every file of the chunk with `results[fileId]`, trashed by default. */
function answer(chunk: readonly QueuedPicture[], results: Record<number, string> = {}): TrashResponseFile[][] {
	return chunk.map(({ files }) => files.map(({ fileId }) => ({ fileId, result: results[fileId] ?? 'trashed' })))
}

/** The queue after sending and answering its next chunk. */
function sendNext(queue: DeleteQueue, results: Record<number, string> = {}, elapsedMs = 100): DeleteQueue {
	const chunk = nextChunk(queue)
	const ids = chunk.map(({ id }) => id)
	return answerChunk(markSent(queue, ids), ids, answer(chunk, results), elapsedMs)
}

/** The state of each entry by picture id. */
function states(queue: DeleteQueue): Record<number, string> {
	return Object.fromEntries(queue.entries.map(({ picture, state }) => [picture.id, state]))
}

describe('delete queue chunks', () => {
	it('sends 1 picture first, then twice as many up to 10, one request in flight', () => {
		let queue = createQueue('run-1', pictures(40))
		const sizes: number[] = []
		while (isQueueRunning(queue)) {
			sizes.push(nextChunk(queue).length)
			queue = sendNext(queue)
		}

		expect(DELETE_QUEUE_LIMITS).toEqual({ first: 1, pictures: 10, files: 500, inFlight: 1 })
		expect(sizes).toEqual([1, 2, 4, 8, 10, 10, 5])
		expect(queueProgress(queue)).toMatchObject({ total: 40, done: 40, moved: 40 })
		expect(queueEnd(queue)).toBe('done')
	})

	it('keeps a chunk within 500 files and sends a larger picture alone', () => {
		let queue = createQueue('run-1', [picture(1000), picture(2000, 'A', 300), picture(3000, 'A', 300), picture(4000, 'A', 600), picture(5000)])
		queue = sendNext(queue)

		expect(nextChunk(queue).map(({ id }) => id)).toEqual([2000])
		queue = sendNext(queue)
		expect(nextChunk(queue).map(({ id }) => id)).toEqual([3000])
		queue = sendNext(queue)
		expect(nextChunk(queue).map(({ id }) => id)).toEqual([4000])
		queue = sendNext(queue)
		expect(nextChunk(queue).map(({ id }) => id)).toEqual([5000])
	})

	it('takes the full picture limit from the start without a first size', () => {
		expect(nextChunk(createQueue('run-1', pictures(5)), { pictures: 3, files: 500 }).map(({ id }) => id)).toEqual([1, 2, 3])
	})

	it('sends nothing while a chunk is in flight, when empty or once stopping', () => {
		const queue = createQueue('run-1', pictures(3))
		const sent = markSent(queue, [1])

		expect(nextChunk(createQueue('run-1', []))).toEqual([])
		expect(nextChunk(sent)).toEqual([])
		expect(nextChunk(stopQueue(queue))).toEqual([])
		expect(isQueueRunning(createQueue('run-1', []))).toBe(false)
		expect(isQueueRunning(sent)).toBe(true)
	})
})

describe('delete queue answers', () => {
	it('counts moved, skipped, unkept and failed pictures with the reason', () => {
		let queue = createQueue('run-1', [picture(10), picture(20), picture(30), picture(40, 'B', 2), picture(50, 'B', 2), picture(60, 'B'), picture(70, 'B')])
		queue = markSent(queue, [10, 20, 30, 40, 50, 60, 70])
		const sent = queue.entries.map(({ picture }) => picture)
		queue = answerChunk(queue, [10, 20, 30, 40, 50, 60, 70], answer(sent, { 20: 'decisionChanged', 30: 'tooLarge', 40: 'trashed', 41: 'locked', 50: 'skipped', 51: 'notPermitted', 60: 'surprise' }).filter((files) => files[0]!.fileId !== 70), 200)

		expect(states(queue)).toEqual({ 10: 'moved', 20: 'skipped', 30: 'unkept', 40: 'failed', 50: 'failed', 60: 'failed', 70: 'failed' })
		expect(queue.entries.map(({ reason }) => reason)).toEqual([null, 'decisionChanged', 'tooLarge', 'locked', 'notPermitted', 'failed', 'failed'])
		expect(queue.entries[2]!.unkept).toEqual([30])
		expect(queueProgress(queue)).toMatchObject({ total: 7, done: 7, moved: 1, skipped: 1, unkept: 1, failed: 4, files: 1, bytes: 100 })
	})

	it('names the sibling skip only when no other reason is given', () => {
		let queue = createQueue('run-1', [picture(10, 'A', 2)])
		queue = answerChunk(markSent(queue, [10]), [10], [[{ fileId: 10, result: 'skipped' }, { fileId: 11, result: 'trashed' }]], 50)

		expect(queue.entries[0]).toMatchObject({ state: 'failed', reason: 'skipped' })
	})

	it('counts a changed picture as skipped', () => {
		const queue = sendNext(createQueue('run-1', [picture(1)]), { 1: 'changed' })

		expect(queue.entries[0]).toMatchObject({ state: 'skipped', reason: 'changed' })
		expect(queueEnd(queue)).toBe('done')
	})

	it('takes a 429 chunk back unanswered and fails a chunk with its reason', () => {
		let queue = markSent(createQueue('run-1', pictures(3)), [1])
		queue = requeueChunk(queue, [1])

		expect(states(queue)).toEqual({ 1: 'queued', 2: 'queued', 3: 'queued' })
		expect(queue.sentChunks).toBe(1)
		queue = failChunk(markSent(queue, [1]), [1], 'noAnswer')
		expect(queue.entries[0]).toMatchObject({ state: 'failed', reason: 'noAnswer' })
		expect(queueProgress(queue)).toMatchObject({ done: 1, failed: 1 })
	})

	it('fails the rest as not sent', () => {
		const queue = endRest(sendNext(createQueue('run-1', pictures(3))), 'notSent')

		expect(queue.entries.map(({ state, reason }) => [state, reason])).toEqual([['moved', null], ['failed', 'notSent'], ['failed', 'notSent']])
		expect(queueEnd(queue)).toBe('partial')
	})

	it('queues the unkept files again marked permanent', () => {
		let queue = createQueue('run-1', [picture(10, 'A', 2), picture(20)])
		queue = answerChunk(markSent(queue, [10, 20]), [10, 20], [[{ fileId: 10, result: 'trashed' }, { fileId: 11, result: 'noTrashBin' }], [{ fileId: 20, result: 'trashed' }]], 50)
		queue = deletePermanently(queue, [11, 99])

		expect(queue.entries[0]).toMatchObject({ state: 'queued', reason: null, unkept: [] })
		expect(queue.entries[0]!.picture.files).toEqual([{ fileId: 11, etag: 'e11', permanent: true }])
		expect(nextChunk(queue).map(({ id }) => id)).toEqual([10])
		expect(deletePermanently(queue, [20]).entries[1]!.state).toBe('moved')
	})
})

describe('delete queue append and keep', () => {
	it('appends a second run to the same queue without sending a picture twice', () => {
		let queue = sendNext(createQueue('run-1', pictures(3)))
		queue = appendPictures(queue, [picture(1), picture(3), picture(4, 'B'), picture(4, 'B'), picture(5, 'B')])

		expect(queue.entries.map(({ picture }) => picture.id)).toEqual([1, 2, 3, 4, 5])
		expect(queueProgress(queue).total).toBe(5)
		expect(queueProgress(queue).folders.map(({ folder }) => folder)).toEqual(['A', 'B'])
	})

	it('queues a failed or skipped picture again with its fresh listing and runs a stopped queue again', () => {
		let queue = stopQueue(sendNext(createQueue('run-1', pictures(2)), { 1: 'locked' }))
		queue = appendPictures(queue, [{ ...picture(1), files: [{ fileId: 1, etag: 'fresh' }] }])

		expect(queue.stopping).toBe(false)
		expect(queue.entries.map(({ picture, state }) => [picture.id, state])).toEqual([[2, 'queued'], [1, 'queued']])
		expect(queue.entries[1]!.picture.files[0]!.etag).toBe('fresh')
	})

	it('takes a queued picture out on Keep, a sent one stays with the server check', () => {
		let queue = markSent(createQueue('run-1', [picture(1), picture(2, 'A', 2), picture(4)]), [1])
		queue = keepPictures(queue, [1, 3])

		expect(queue.entries.map(({ picture }) => picture.id)).toEqual([1, 4])
		expect(queueProgress(queue).total).toBe(2)
	})
})

describe('delete queue stop and ends', () => {
	it('ends stopped with queued pictures left, failed when nothing moved', () => {
		const stopped = stopQueue(sendNext(createQueue('run-1', pictures(3))))
		const failed = sendNext(createQueue('run-1', pictures(1)), { 1: 'locked' })

		expect(isQueueRunning(stopped)).toBe(false)
		expect(queueEnd(stopped)).toBe('stopped')
		expect(queueEnd(stopQueue(sendNext(createQueue('run-1', pictures(1)))))).toBe('done')
		expect(queueEnd(failed)).toBe('failed')
		expect(queueEnd(createQueue('run-1', []))).toBe('done')
	})
})

describe('delete queue progress and time left', () => {
	it('counts per folder with the failure reasons', () => {
		let queue = createQueue('run-1', [picture(1, 'A'), picture(2, 'B'), picture(3, 'B'), picture(4, 'B'), picture(5, 'B')])
		queue = sendNext(queue)
		queue = sendNext(queue, { 2: 'locked', 3: 'locked' })
		queue = sendNext(queue, { 4: 'notPermitted' })

		expect(queueProgress(queue).folders).toEqual([
			{ folder: 'A', total: 1, done: 1, moved: 1, failed: 0, reasons: [] },
			{ folder: 'B', total: 4, done: 4, moved: 1, failed: 3, reasons: [{ reason: 'locked', count: 2 }, { reason: 'notPermitted', count: 1 }] },
		])
	})

	it('estimates the time left from the answered requests, from the given count on', () => {
		let queue = createQueue('run-1', pictures(50))
		for (let chunk = 0; chunk < 4; chunk++) {
			queue = sendNext(queue, {}, 300)
		}

		expect(queueProgress(queue).done).toBe(15)
		expect(remainingMs(queue, 30)).toBeNull()
		expect(remainingMs(queue, 15)).toBe(Math.round(1200 / 15 * 35))
		expect(remainingMs(createQueue('run-1', []), 0)).toBeNull()
	})
})

describe('delete queue try again', () => {
	it('lists the failed pictures and sends only them again from 1 picture', () => {
		let queue = createQueue('run-1', pictures(4))
		queue = sendNext(queue)
		queue = sendNext(queue, { 2: 'locked', 3: 'locked' })
		queue = endRest(queue, 'notSent')

		expect(failedPictures(queue).map(({ id }) => id)).toEqual([2, 3, 4])
		queue = retryFailed(queue, [picture(2), picture(4), picture(1)])

		expect(states(queue)).toEqual({ 1: 'moved', 2: 'queued', 3: 'skipped', 4: 'queued' })
		expect(queue.sentChunks).toBe(0)
		expect(nextChunk(queue).map(({ id }) => id)).toEqual([2])
		expect(queueEnd(sendNext(sendNext(queue)))).toBe('done')
	})
})
