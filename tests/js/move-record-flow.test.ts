import type { PictureFile } from '../../src/logic/delete-summary.ts'
import type { TextStore } from '../../src/shared/logged-storage.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { Answer } from './move-fixtures.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { filesOf } from '../../src/logic/delete-summary.ts'
import { MOVE_RECORD_MAX_AGE_S } from '../../src/logic/move-record.ts'
import { useMoveRecord } from '../../src/move/move-record-flow.ts'
import { loggedStorage } from '../../src/shared/logged-storage.ts'
import { allMoved, moveFlow } from './move-fixtures.ts'

const KEY = 'honeycomb.move-record.anna'
const AT = 1_800_000_000
const STORED = '{"v":1,"at":1800000000,"p":[4,5],"m":[1],"f":{"changed":[2]}}'

/** A store over a map, with every value written in order. */
function memoryStore(items = new Map<string, string>()) {
	const written: string[] = []
	const store: TextStore = {
		read: (key) => items.get(key) ?? null,
		write: (key, value) => {
			written.push(value)
			items.set(key, value)
		},
		remove: (key) => void items.delete(key),
	}
	return { store, items, written }
}

/** A record over `items` for the user anna at `now`, the listing holding `listed`. */
function recordOver(items: Map<string, string>, now = AT, listed: readonly PictureFile[] = []) {
	const memory = memoryStore(items)
	return { ...memory, record: useMoveRecord({ store: memory.store, user: 'anna', now: () => now, listed: () => listed }) }
}

describe('useMoveRecord', () => {
	// spec: MOVE-003.11
	it('shows the counts of an interrupted move on load and sends nothing', () => {
		const { record } = recordOver(new Map([[KEY, STORED]]))

		expect(record.notice.value).toEqual({ moved: 1, failed: 1, notStarted: 2 })
		expect(record.report.value).toBeNull()
	})

	// spec: MOVE-003.12
	it('opens the report from the listing and removes the record when it closes', () => {
		const { single, sunset } = moveFlow()
		const { record, items } = recordOver(new Map([[KEY, STORED]]), AT, [...filesOf(single), ...filesOf(sunset)])

		record.showReport()

		expect(record.notice.value).toBeNull()
		expect(record.report.value!.moved).toBe(1)
		expect(record.report.value!.rows.map(({ fileId, file, result }) => [fileId, file?.entry.path ?? null, result])).toEqual([[2, null, 'changed'], [4, '/Trip/IMG_2.JPG', null], [5, '/Trip/sunset.JPG', null]])
		expect(items.has(KEY)).toBe(true)
		record.closeReport()
		expect(record.report.value).toBeNull()
		expect(items.has(KEY)).toBe(false)
	})

	// spec: MOVE-003.12
	it('removes the record on Dismiss', () => {
		const { record, items } = recordOver(new Map([[KEY, STORED]]))

		record.dismiss()

		expect(record.notice.value).toBeNull()
		expect(items.has(KEY)).toBe(false)
	})

	// spec: MOVE-003.13
	it.each([
		['older than 24 hours', STORED, AT + MOVE_RECORD_MAX_AGE_S + 1],
		['of another version', STORED.replace('"v":1', '"v":0'), AT],
		['broken', 'not json', AT],
	])('drops a record %s without a notice', (_, text, now) => {
		const { record, items } = recordOver(new Map([[KEY, text]]), now)

		expect(record.notice.value).toBeNull()
		expect(items.has(KEY)).toBe(false)
	})

	// spec: MOVE-003.13
	it('reads no other user\'s record and shows nothing without a user', () => {
		const items = new Map([['honeycomb.move-record.ben', STORED]])
		const { record } = recordOver(items)
		const memory = memoryStore(new Map([[KEY, STORED]]))
		const anonymous = useMoveRecord({ store: memory.store, user: null, now: () => AT, listed: () => [] })

		expect(record.notice.value).toBeNull()
		expect(items.has('honeycomb.move-record.ben')).toBe(true)
		expect(anonymous.notice.value).toBeNull()
		anonymous.start([1])
		expect(memory.written).toEqual([])
	})
})

describe('useMoveFlow: the move record', () => {
	// spec: MOVE-003.9, MOVE-003.13
	it('writes the record before the first request and after each answer, and removes it once the requests ended', async () => {
		const { store, items, written } = memoryStore()
		const record = useMoveRecord({ store, user: 'anna', now: () => AT, listed: () => [] })
		const answers: Answer[] = [allMoved(), async (request) => request.map((files) => files.map(({ fileId }) => ({ fileId, result: 'locked', replaced: false })))]
		const { moving, pair, single } = moveFlow((request) => answers.shift()!(request), { chunks: { pictures: 1, files: 500 }, record })
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		await moving.confirm()

		expect(written).toEqual([
			'{"v":1,"at":1800000000,"p":[2,1,4],"m":[],"f":{}}',
			'{"v":1,"at":1800000000,"p":[4],"m":[2,1],"f":{}}',
			'{"v":1,"at":1800000000,"p":[],"m":[2,1],"f":{"locked":[4]}}',
		])
		expect(items.has(KEY)).toBe(false)
		expect(moving.report.value!.failed.map(({ file, result }) => [file.entry.fileId, result])).toEqual([[4, 'locked']])
	})

	// spec: MOVE-003.11
	it('keeps the record while a request is unanswered, so a reload finds it', async () => {
		const { store, items } = memoryStore()
		const record = useMoveRecord({ store, user: 'anna', now: () => AT, listed: () => [] })
		const answers: Answer[] = [allMoved(), () => new Promise(() => {})]
		const { moving, pair, single } = moveFlow((request) => answers.shift()!(request), { chunks: { pictures: 1, files: 500 }, record })
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		void moving.confirm()
		await flushPromises()

		const reloaded = useMoveRecord({ store, user: 'anna', now: () => AT + 1, listed: () => [] })
		expect(items.get(KEY)).toBe('{"v":1,"at":1800000000,"p":[4],"m":[2,1],"f":{}}')
		expect(reloaded.notice.value).toEqual({ moved: 2, failed: 0, notStarted: 1 })
	})

	// spec: MOVE-003.14
	it('moves as without the record when the storage throws, and logs once', async () => {
		const logged: unknown[] = []
		const store = loggedStorage(() => {
			throw new DOMException('Storage is turned off.', 'SecurityError')
		}, (error) => logged.push(error))
		const record = useMoveRecord({ store, user: 'anna', now: () => AT, listed: () => [] })
		const { moving, pair, single, pictures, sunset } = moveFlow(allMoved(), { chunks: { pictures: 1, files: 500 }, record })
		moving.open([pair, single])
		moving.choose('/Out')
		await flushPromises()

		await moving.confirm()

		expect(record.notice.value).toBeNull()
		expect(pictures.value).toEqual([sunset])
		expect(logged).toHaveLength(1)
	})
})
