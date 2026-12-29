// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { answerItem, copyEnd, copyProgress, createCopyQueue, failItem, markCopying, nextItem, reloadedQueue, requeue, settleQueue, stopQueue } from '../../../src/logic/immich-copy-queue.ts'
import { restoreCopy, serialiseCopy, STORED_COPY_VERSION, StoredCopyError, storedCopyKey } from '../../../src/logic/immich-copy-storage.ts'
import { queued, run } from './immich-copy-fixtures.ts'

const verified = { status: 'verified', folder: 'Photos/2026/07_Juli/Trip', files: ['name-a.jpg'] } as const

describe('the copy queue', () => {
	// spec: IMMICH-008.21
	it('copies picture after picture and counts the verified bytes', () => {
		let queue = run('a', 'bb')
		expect(nextItem(queue)?.key).toBe('a')

		queue = answerItem(markCopying(queue, 'a'), 'a', verified)

		expect(nextItem(queue)?.key).toBe('bb')
		expect(queue.items[0]).toMatchObject({ state: 'verified', reason: null, path: 'Photos/2026/07_Juli/Trip/name-a.jpg' })
		expect(copyProgress(queue)).toEqual({ total: 2, settled: 1, verified: 1, copied: 1, identical: 0, skipped: 0, failed: 0, notCopied: 1, bytesDone: 100, bytesTotal: 300 })
	})

	// spec: IMMICH-008.31
	it('sends the first photo of a folder alone, and never two first photos of new folders at once', () => {
		const items = [['a', 'x'], ['b', 'x'], ['c', 'y']].map(([key, folder]) => ({ ...queued(key!), folder: folder! }))
		let queue = createCopyQueue('copy-1', 'family', '/Photos', items)

		queue = markCopying(queue, nextItem(queue)!.key)
		expect(nextItem(queue)).toBeNull()
		queue = answerItem(queue, 'a', verified)
		queue = markCopying(queue, 'b')
		expect(nextItem(queue)?.key).toBe('c')
		queue = markCopying(queue, 'c')
		expect(nextItem(queue)).toBeNull()
	})

	// spec: IMMICH-008.32
	it('names an earlier copy at the root of the files without an empty folder', () => {
		const queue = answerItem(createCopyQueue('copy-1', 'family', '/Photos', [queued('a')]), 'a', { status: 'identical', folder: '', files: ['a.jpg'] })

		expect(queue.items[0]!.path).toBe('a.jpg')
	})

	// spec: IMMICH-008.31, IMMICH-008.32
	it('takes a folder as new still after a photo copied before, which lies elsewhere, but not after an identical one', () => {
		const run = (before: boolean) => {
			const queue = createCopyQueue('copy-1', 'family', '/Photos', [{ ...queued('a'), before }, queued('b'), queued('c')])
			return markCopying(answerItem(queue, 'a', { status: 'identical', folder: 'Old', files: ['a.jpg'] }), 'b')
		}

		expect(nextItem(run(true))).toBeNull()
		expect(nextItem(run(false))?.key).toBe('c')
	})

	// spec: IMMICH-008.31
	it('takes a folder whose first photo failed as new still', () => {
		const queue = failItem(run('a', 'b', 'c'), 'a', 'checksum')

		expect(nextItem(markCopying(queue, 'b'))).toBeNull()
	})

	// spec: IMMICH-008.22
	it('ends done when every picture was verified, identical or skipped', () => {
		let queue = run('a', 'b', 'c')
		queue = answerItem(queue, 'a', verified)
		queue = answerItem(queue, 'b', { status: 'identical', folder: 'Photos', files: ['x.jpg'] })
		queue = answerItem(queue, 'c', { status: 'skipped', folder: 'Photos', files: [] })

		expect(copyEnd(settleQueue(queue))).toBe('done')
		expect(queue.items.map(({ path }) => path)).toEqual(['Photos/2026/07_Juli/Trip/name-a.jpg', 'Photos/x.jpg', null])
	})

	// spec: IMMICH-008.19, IMMICH-008.22
	it('ends partial with each failed picture\'s reason, an unknown reason as failed', () => {
		let queue = run('a', 'b', 'c')
		queue = answerItem(queue, 'a', verified)
		queue = answerItem(queue, 'b', { status: 'failed', folder: '', files: [], reason: 'checksum' })
		queue = answerItem(queue, 'c', { status: 'failed', folder: '', files: [], reason: 'later' })

		expect(copyEnd(settleQueue(queue))).toBe('partial')
		expect(queue.items.map(({ reason }) => reason)).toEqual([null, 'checksum', 'failed'])
	})

	// spec: IMMICH-008.22
	it('ends failed when nothing was verified and something failed', () => {
		const queue = failItem(failItem(run('a', 'b'), 'a', 'noAnswer'), 'b', 'failed')

		expect(copyEnd(settleQueue(queue))).toBe('failed')
	})

	// spec: IMMICH-008.21, IMMICH-008.22
	it('lets Stop start no further picture; what was left is not copied and the end is stopped', () => {
		let queue = answerItem(run('a', 'b', 'c'), 'a', verified)
		queue = stopQueue(markCopying(queue, 'b'))

		expect(nextItem(queue)).toBeNull()
		const settled = settleQueue(queue)
		expect(settled.items.map(({ state }) => state)).toEqual(['verified', 'notCopied', 'notCopied'])
		expect(copyEnd(settled)).toBe('stopped')
		expect(copyProgress(settled).notCopied).toBe(2)
	})

	// spec: IMMICH-008.22
	it('queues the failed pictures again for Try again, and those Stop left for Copy the rest', () => {
		let queue = settleQueue(stopQueue(failItem(run('a', 'b', 'c'), 'a', 'checksum')))

		const tried = requeue(queue, ['failed'])
		queue = requeue(queue, ['notCopied'])

		expect(tried.items.map(({ state, reason }) => [state, reason])).toEqual([['waiting', null], ['notCopied', null], ['notCopied', null]])
		expect(tried.stopping).toBe(false)
		expect(queue.items.map(({ state }) => state)).toEqual(['failed', 'waiting', 'waiting'])
	})

	// spec: IMMICH-008.23
	it('finds a picture that was in flight at a reload waiting again', () => {
		const queue = reloadedQueue(stopQueue(markCopying(run('a', 'b'), 'a')))

		expect(queue.items.map(({ state }) => state)).toEqual(['waiting', 'waiting'])
		expect(queue.stopping).toBe(false)
	})

	it('takes an empty run as done', () => {
		expect(copyEnd(run())).toBe('done')
	})
})

describe('the stored copy run', () => {
	// spec: IMMICH-008.23
	it('keeps every picture with its state, sidecar and reason across a reload', () => {
		const queue = failItem(answerItem(createCopyQueue('copy-1', 'family', '/Photos', [queued('a', { extension: 'jpg.xmp', bytes: 'PHg+' }), queued('b')]), 'a', verified), 'b', 'size')

		expect(restoreCopy(serialiseCopy(queue))).toEqual(queue)
		expect(storedCopyKey('alice')).toBe('honeycomb.immichCopy.alice')
	})

	it.each([
		['no JSON', '{'],
		['another version', JSON.stringify({ version: STORED_COPY_VERSION + 1, runId: 'r', connectionId: 'c', target: '/', items: [] })],
		['no items', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/' })],
		['an item without key', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [{ ...queued('a'), key: 1, state: 'waiting', reason: null, path: null }] })],
		['an item without members', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [{ ...queued('a'), members: [], state: 'waiting', reason: null, path: null }] })],
		['a broken sidecar', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [{ ...queued('a'), sidecar: { extension: 1 }, state: 'waiting', reason: null, path: null }] })],
		['an unknown state', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [{ ...queued('a'), state: 'lost', reason: null, path: null }] })],
		['an unknown reason', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [{ ...queued('a'), state: 'failed', reason: 'why', path: null }] })],
		['a path that is no text', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [{ ...queued('a'), state: 'verified', reason: null, path: 3 }] })],
		['an item that is no object', JSON.stringify({ version: STORED_COPY_VERSION, runId: 'r', connectionId: 'c', target: '/', items: [3] })],
	])('refuses a stored run with %s', (_name, text) => {
		expect(() => restoreCopy(text)).toThrow(StoredCopyError)
	})
})
