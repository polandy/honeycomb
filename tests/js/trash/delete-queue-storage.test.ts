// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { QueuedPicture } from '../../../src/logic/delete-queue.ts'

import { describe, expect, it } from 'vitest'
import { restoreQueue, serialiseQueue, STORED_QUEUE_VERSION, StoredQueueError, storedQueueKey } from '../../../src/logic/delete-queue-storage.ts'
import { answerChunk, createQueue, markSent, nextChunk, stopQueue } from '../../../src/logic/delete-queue.ts'

const PICTURES: QueuedPicture[] = [
	{ id: 1, folder: 'Photos/2026', files: [{ fileId: 1, etag: 'e1' }, { fileId: 2, etag: 'e2' }], bytes: 300 },
	{ id: 3, folder: 'Photos/2025', files: [{ fileId: 3, etag: 'e3', permanent: true }], bytes: 100 },
	{ id: 4, folder: 'Photos/2026', files: [{ fileId: 4, etag: 'e4' }], bytes: 100 },
	{ id: 5, folder: 'Photos/2026', files: [{ fileId: 5, etag: 'e5' }], bytes: 100 },
]

/** A stored entry of version 1 with `pictures`, otherwise valid. */
function stored(fields: Record<string, unknown>): string {
	return JSON.stringify({ version: 1, runId: 'run-1', expect: 'rejected', folders: ['A'], pictures: [], ...fields })
}

describe('delete queue storage', () => {
	it('names the user in the key', () => {
		expect(storedQueueKey('alice')).toBe('honeycomb.deleteQueue.alice')
		expect(storedQueueKey('bob')).not.toBe(storedQueueKey('alice'))
	})

	it('stores the run id, the folders and per picture not yet answered its file ids and ETags, no names', () => {
		let queue = createQueue('run-7', PICTURES)
		const first = nextChunk(queue)
		queue = answerChunk(markSent(queue, [first[0]!.id]), [1], [[{ fileId: 1, result: 'trashed' }, { fileId: 2, result: 'trashed' }]], 50)
		queue = markSent(queue, [3])

		const text = serialiseQueue(queue)

		expect(JSON.parse(text)).toEqual({
			version: STORED_QUEUE_VERSION,
			runId: 'run-7',
			expect: 'rejected',
			folders: ['Photos/2025', 'Photos/2026'],
			pictures: [
				{ id: 3, folder: 0, bytes: 100, files: [{ fileId: 3, etag: 'e3', permanent: true }] },
				{ id: 4, folder: 1, bytes: 100, files: [{ fileId: 4, etag: 'e4' }] },
				{ id: 5, folder: 1, bytes: 100, files: [{ fileId: 5, etag: 'e5' }] },
			],
		})
		expect(STORED_QUEUE_VERSION).toBe(1)
	})

	it('restores the stored pictures as a fresh queue, the one in flight queued again', () => {
		const queue = stopQueue(markSent(createQueue('run-7', PICTURES), [1]))

		const restored = restoreQueue(serialiseQueue(queue))

		expect(restored.runId).toBe('run-7')
		expect(restored.stopping).toBe(false)
		expect(restored.sentChunks).toBe(0)
		expect(restored.entries.map(({ picture, state }) => [picture, state])).toEqual(PICTURES.map((picture) => [picture, 'queued']))
	})

	it('refuses an entry that is not valid JSON, of another version or of the wrong shape', () => {
		const invalid = [
			'{not json',
			'null',
			'[]',
			stored({ version: 2 }),
			stored({ runId: 7 }),
			stored({ expect: 'rawRemovable' }),
			stored({ folders: 'A' }),
			stored({ folders: [1] }),
			stored({ pictures: {} }),
			stored({ pictures: [null] }),
			stored({ pictures: [{ id: '1', folder: 0, bytes: 1, files: [{ fileId: 1, etag: 'e' }] }] }),
			stored({ pictures: [{ id: 1, folder: 1, bytes: 1, files: [{ fileId: 1, etag: 'e' }] }] }),
			stored({ pictures: [{ id: 1, folder: -1, bytes: 1, files: [{ fileId: 1, etag: 'e' }] }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: -1, files: [{ fileId: 1, etag: 'e' }] }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: 1, files: [] }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: 1, files: 'x' }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: 1, files: [null] }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: 1, files: [{ fileId: 1.5, etag: 'e' }] }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: 1, files: [{ fileId: 1, etag: 3 }] }] }),
			stored({ pictures: [{ id: 1, folder: 0, bytes: 1, files: [{ fileId: 1, etag: 'e', permanent: false }] }] }),
		]

		for (const text of invalid) {
			expect(() => restoreQueue(text), text).toThrow(StoredQueueError)
		}
	})

	it('restores an empty queue', () => {
		expect(restoreQueue(stored({})).entries).toEqual([])
	})
})
