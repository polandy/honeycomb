// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue, QueuedPicture, RunAnswer, ServerRun } from '../../../src/logic/delete-queue.ts'

import { describe, expect, it } from 'vitest'
import { applyAnswers, endRest, queueEnd, queueOfRun, queueProgress, remainingMs, stopQueue } from '../../../src/logic/delete-queue.ts'

/** A picture of `files` files with ids from `id` on, in `folder`, 100 bytes a file. */
function picture(id: number, folder = 'A', files = 1): QueuedPicture {
	return { id, folder, files: Array.from({ length: files }, (_, index) => ({ fileId: id + index, etag: `e${id + index}` })), bytes: files * 100 }
}

/** Pictures with ids 1..count, one file each. */
function pictures(count: number, folder = 'A'): QueuedPicture[] {
	return Array.from({ length: count }, (_, index) => picture(index + 1, folder))
}

/** The server's run of the pictures in full, all queued, no answer yet. */
function run(of: readonly QueuedPicture[], changes: Partial<ServerRun> = {}): ServerRun {
	return { id: 'run-1', state: 'running', total: of.length, answered: 0, reason: null, answers: [], pictures: of, queued: of.map(({ id }) => id), ...changes }
}

/** The server's answers of the pictures: every file with `results[fileId]`, trashed by default. */
function answers(of: readonly QueuedPicture[], results: Record<number, string> = {}): RunAnswer[] {
	return of.map(({ id, files }) => ({ id, files: files.map(({ fileId }) => ({ fileId, result: results[fileId] ?? 'trashed' })) }))
}

/** The state of each entry by picture id. */
function states(queue: DeleteQueue): Record<number, string> {
	return Object.fromEntries(queue.entries.map(({ picture, state }) => [picture.id, state]))
}

describe('delete queue answers', () => {
	it('counts moved, skipped, unkept and failed pictures with the reason', () => {
		const sent = [picture(10), picture(20), picture(30), picture(40, 'B', 2), picture(50, 'B', 2), picture(60, 'B')]
		const queue = applyAnswers(queueOfRun(run(sent)), answers(sent, { 20: 'decisionChanged', 30: 'tooLarge', 40: 'trashed', 41: 'locked', 50: 'skipped', 51: 'notPermitted', 60: 'surprise' }), 200)

		expect(states(queue)).toEqual({ 10: 'moved', 20: 'skipped', 30: 'unkept', 40: 'failed', 50: 'failed', 60: 'failed' })
		expect(queue.entries.map(({ reason }) => reason)).toEqual([null, 'decisionChanged', 'tooLarge', 'locked', 'notPermitted', 'failed'])
		expect(queue.entries[2]!.unkept).toEqual([30])
		expect(queueProgress(queue)).toMatchObject({ total: 6, done: 6, moved: 1, skipped: 1, unkept: 1, failed: 3, files: 1, bytes: 100 })
	})

	it('names Stop for the rest of a picture partly moved, as a sibling skip always comes with its cause', () => { // spec: DELETE-005.27
		const queue = applyAnswers(queueOfRun(run([picture(10, 'A', 2)])), [{ id: 10, files: [{ fileId: 10, result: 'skipped' }, { fileId: 11, result: 'trashed' }] }], 50)

		expect(queue.entries[0]).toMatchObject({ state: 'failed', reason: 'stoppedFirst' })
	})

	// spec: DELETE-005.27
	it('counts a picture Stop held back as skipped with that reason, one partly moved before as failed', () => {
		const of = [picture(1), picture(2, 'A', 2)]
		const queue = applyAnswers(queueOfRun(run(of)), [{ id: 1, files: of[0]!.files.map(({ fileId }) => ({ fileId, result: 'skipped' })) }, { id: 2, files: of[1]!.files.map(({ fileId }, index) => ({ fileId, result: index === 0 ? 'trashed' : 'skipped' })) }], 0)

		expect(queue.entries.map(({ state, reason }) => [state, reason])).toEqual([['skipped', 'stoppedFirst'], ['failed', 'stoppedFirst']])
		expect(queueProgress(queue)).toMatchObject({ skipped: 1, heldBack: 1, failed: 1 })
	})

	// spec: DELETE-005.13
	it('counts a changed or vanished picture as skipped, and one partly gone after a resend as moved', () => {
		const sent = [picture(1), picture(2), picture(3, 'A', 2)]
		const queue = applyAnswers(queueOfRun(run(sent)), answers(sent, { 1: 'changed', 2: 'notFound', 3: 'notFound' }), 0)

		expect(queue.entries.map(({ state, reason }) => [state, reason])).toEqual([['skipped', 'changed'], ['skipped', 'notFound'], ['moved', null]])
		expect(queueEnd(queue)).toBe('done')
	})

	it('lets the latest answer of a picture win and ignores answers of pictures it does not hold', () => {
		const queue = queueOfRun(run([picture(1)]))
		const answered = applyAnswers(applyAnswers(queue, [{ id: 1, files: [{ fileId: 1, result: 'tooLarge' }] }, { id: 9, files: [] }], 100), [{ id: 1, files: [{ fileId: 1, result: 'deleted' }] }], 100)

		expect(states(answered)).toEqual({ 1: 'moved' })
		expect([answered.answeredPictures, answered.answeredMs]).toEqual([3, 200])
		expect(applyAnswers(queue, [], 500)).toBe(queue)
	})

	it('fails the rest as not sent', () => {
		const queue = endRest(applyAnswers(queueOfRun(run(pictures(2))), answers([picture(1)]), 0), 'notSent')

		expect(queue.entries.map(({ state, reason }) => [state, reason])).toEqual([['moved', null], ['failed', 'notSent']])
	})
})

describe('delete queue of a server run', () => {
	// spec: DELETE-005.46
	it('takes the pictures, their answers and those queued again from a run answered in full', () => {
		const all = pictures(3)
		const queue = queueOfRun(run(all, { state: 'stopping', answered: 3, answers: answers(all, { 3: 'locked' }), queued: [3] }))

		expect(states(queue)).toEqual({ 1: 'moved', 2: 'moved', 3: 'queued' })
		expect([queue.runId, queue.stopping, queue.answeredPictures]).toEqual(['run-1', true, 0])
		expect(queueOfRun({ id: 'r', state: 'done', total: 0, answered: 0, reason: null, answers: [] }).entries).toEqual([])
	})
})

describe('delete queue stop and ends', () => {
	// spec: DELETE-005.46, DELETE-005.27
	it.each([[1], [0]])('still ends stopped when a stopped run is read in full with %i moved', (moved) => {
		const all = pictures(3)
		const queue = queueOfRun(run(all, { state: 'stopped', answered: moved, answers: answers(all.slice(0, moved)), queued: all.slice(moved).map(({ id }) => id) }))

		expect(queueEnd(queue)).toBe('stopped')
		expect(queueProgress(queue).moved).toBe(moved)
	})

	it('ends stopped with queued pictures left, failed when nothing moved', () => {
		const stopped = stopQueue(applyAnswers(queueOfRun(run(pictures(3))), answers([picture(1)]), 0))
		const failed = applyAnswers(queueOfRun(run(pictures(1))), answers(pictures(1), { 1: 'locked' }), 0)

		expect(queueEnd(stopped)).toBe('stopped')
		expect(queueEnd(stopQueue(applyAnswers(queueOfRun(run(pictures(1))), answers(pictures(1)), 0)))).toBe('done')
		expect(queueEnd(failed)).toBe('failed')
		expect(queueEnd(applyAnswers(queueOfRun(run(pictures(1))), answers(pictures(1), { 1: 'decisionChanged' }), 0))).toBe('failed')
		expect(queueEnd(applyAnswers(queueOfRun(run([picture(1, 'A', 2)])), answers([picture(1, 'A', 2)], { 2: 'locked' }), 0))).toBe('partial')
		expect(queueEnd(queueOfRun(run([])))).toBe('done')
	})
})

describe('delete queue progress and time left', () => {
	it('counts per folder with the failure reasons', () => {
		const all = [picture(1, 'A'), picture(2, 'B'), picture(3, 'B'), picture(4, 'B'), picture(5, 'B')]
		const queue = applyAnswers(queueOfRun(run(all)), answers(all, { 2: 'locked', 3: 'locked', 4: 'notPermitted' }), 0)

		expect(queueProgress(queue).folders).toEqual([
			{ folder: 'A', total: 1, done: 1, moved: 1, failed: 0, reasons: [] },
			{ folder: 'B', total: 4, done: 4, moved: 1, failed: 3, reasons: [{ reason: 'locked', count: 2 }, { reason: 'notPermitted', count: 1 }] },
		])
	})

	it('estimates the time left from the answered steps, from the given count on', () => {
		const all = pictures(50)
		const queue = applyAnswers(queueOfRun(run(all)), answers(all.slice(0, 15)), 1200)

		expect(queueProgress(queue).done).toBe(15)
		expect(remainingMs(queue, 30)).toBeNull()
		expect(remainingMs(queue, 15)).toBe(Math.round(1200 / 15 * 35))
		expect(remainingMs(queueOfRun(run([])), 0)).toBeNull()
	})
})
