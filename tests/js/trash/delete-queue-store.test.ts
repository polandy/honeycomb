// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { QueuedPicture } from '../../../src/logic/delete-queue.ts'

import { describe, expect, it, vi } from 'vitest'
import { serialiseQueue } from '../../../src/logic/delete-queue-storage.ts'
import { createQueue, PICTURE_STATE } from '../../../src/logic/delete-queue.ts'
import { deleteQueueStore } from '../../../src/trash/delete-queue-store.ts'

const PICTURES: QueuedPicture[] = [
	{ id: 1, folder: 'Photos/Alps', files: [{ fileId: 1, etag: 'e1' }, { fileId: 2, etag: 'e2' }], bytes: 300 },
	{ id: 3, folder: 'Photos/Beach', files: [{ fileId: 3, etag: 'e3' }], bytes: 100 },
]

/** A storage over a map, whose writes throw when `full`. */
function memory(entries: Record<string, string> = {}, full = false) {
	const items = new Map(Object.entries(entries))
	const storage = {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: vi.fn((key: string, value: string) => {
			if (full) {
				throw new DOMException('quota', 'QuotaExceededError')
			}
			items.set(key, value)
		}),
		removeItem: vi.fn((key: string) => items.delete(key)),
	}
	return { items, storage: () => storage, raw: storage }
}

describe('the stored delete queue of a user', () => {
	// spec: DELETE-005.34
	it('saves the queue under the user\'s key and loads it back with every picture queued', () => {
		const { items, storage } = memory()
		const store = deleteQueueStore(storage, 'alice', vi.fn())

		expect(store.save(createQueue('run-1', PICTURES))).toBe(true)
		const loaded = store.load()

		expect([...items.keys()]).toEqual(['honeycomb.deleteQueue.alice'])
		expect(loaded?.runId).toBe('run-1')
		expect(loaded?.entries.map(({ picture, state }) => [picture, state])).toEqual(PICTURES.map((picture) => [picture, PICTURE_STATE.queued]))
	})

	// spec: DELETE-005.36
	it('removes the entry', () => {
		const { items, storage } = memory({ 'honeycomb.deleteQueue.alice': serialiseQueue(createQueue('run-1', PICTURES)) })

		deleteQueueStore(storage, 'alice', vi.fn()).remove()

		expect(items.size).toBe(0)
	})

	it('loads nothing when there is no entry', () => {
		const log = vi.fn()

		expect(deleteQueueStore(memory().storage, 'alice', log).load()).toBeNull()
		expect(log).not.toHaveBeenCalled()
	})

	// spec: DELETE-005.38
	it.each([
		['not JSON', '{"version":1,'],
		['another version', JSON.stringify({ version: 2, runId: 'run-1', expect: 'rejected', folders: [], pictures: [] })],
		['a picture without files', JSON.stringify({ version: 1, runId: 'run-1', expect: 'rejected', folders: ['A'], pictures: [{ id: 1, folder: 0, bytes: 1, files: [] }] })],
	])('removes and logs an entry that is %s, and offers nothing', (_, text) => {
		const { items, storage } = memory({ 'honeycomb.deleteQueue.alice': text })
		const log = vi.fn()

		expect(deleteQueueStore(storage, 'alice', log).load()).toBeNull()

		expect(items.has('honeycomb.deleteQueue.alice')).toBe(false)
		expect(log).toHaveBeenCalledTimes(1)
		expect(log.mock.calls[0]![0]).toBe('Dropped a stored delete queue it cannot read')
	})

	it('drops an entry with no picture left without logging it', () => {
		const { items, storage } = memory({ 'honeycomb.deleteQueue.alice': serialiseQueue(createQueue('run-1', [])) })
		const log = vi.fn()

		expect(deleteQueueStore(storage, 'alice', log).load()).toBeNull()

		expect(items.size).toBe(0)
		expect(log).not.toHaveBeenCalled()
	})

	// spec: DELETE-005.38
	it('neither offers nor removes another user\'s entry', () => {
		const bob = serialiseQueue(createQueue('run-b', PICTURES))
		const { items, storage } = memory({ 'honeycomb.deleteQueue.bob': bob })

		expect(deleteQueueStore(storage, 'alice', vi.fn()).load()).toBeNull()

		expect(items.get('honeycomb.deleteQueue.bob')).toBe(bob)
	})

	// spec: DELETE-005.39
	it('answers false when the storage cannot be written or there is no user', () => {
		const full = memory({}, true)
		expect(deleteQueueStore(full.storage, 'alice', vi.fn()).save(createQueue('run-1', PICTURES))).toBe(false)

		const blocked = () => {
			throw new DOMException('blocked', 'SecurityError')
		}
		const store = deleteQueueStore(blocked, 'alice', vi.fn())
		expect(store.save(createQueue('run-1', PICTURES))).toBe(false)
		expect(store.load()).toBeNull()
		expect(() => store.remove()).not.toThrow()

		const nobody = memory()
		const anonymous = deleteQueueStore(nobody.storage, null, vi.fn())
		expect(anonymous.save(createQueue('run-1', PICTURES))).toBe(false)
		expect(anonymous.load()).toBeNull()
		expect(nobody.raw.setItem).not.toHaveBeenCalled()
	})
})
