// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SaveResult } from '../../../src/logic/save-queue.ts'

import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { KEEPALIVE_QUOTA, KEEPALIVE_ROWS } from '../../../src/logic/request-chunks.ts'
import { RateLimitedError } from '../../../src/logic/retry-after.ts'
import { byFileId, saveQueue } from '../../../src/logic/save-queue.ts'

interface Row { fileId: number, value: string }

/** A sender whose saves the test settles one by one, in order. */
function fakeSender() {
	const sent: Row[][] = []
	const keepalive: boolean[] = []
	const settle: { resolve: () => void, reject: (error: Error) => void }[] = []
	const send = (rows: readonly Row[], kept = false) => new Promise<void>((resolve, reject) => {
		sent.push([...rows])
		keepalive.push(kept)
		settle.push({ resolve, reject })
	})
	return { sent, keepalive, send, finish: (index: number) => settle[index]!.resolve(), fail: (index: number, error: Error) => settle[index]!.reject(error) }
}

/** Records each save's result under its name, in the order they settle. */
function recorder() {
	const results: [string, SaveResult<Row>][] = []
	return { results, record: (name: string) => (result: SaveResult<Row>) => results.push([name, result]) }
}

describe('saveQueue', () => {
	// spec: SERIES-005.19
	it('sends one save at a time and then the waiting rows together, the newest per file id', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		void save([{ fileId: 1, value: 'b' }, { fileId: 2, value: 'x' }]).then(record('second'))
		void save([{ fileId: 1, value: 'c' }]).then(record('third'))
		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }]])

		sender.finish(0)
		await flushPromises()
		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }], [{ fileId: 1, value: 'c' }, { fileId: 2, value: 'x' }]])
		expect(results).toEqual([['first', { ok: true }]])

		sender.finish(1)
		await flushPromises()
		expect(results).toEqual([['first', { ok: true }], ['second', { ok: true }], ['third', { ok: true }]])
		expect(sender.sent).toHaveLength(2)
	})

	// spec: SERIES-005.19
	it('answers a failed save once the queue is idle, without the rows a later save stored', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const error = new Error('down')

		void save([{ fileId: 1, value: 'a' }, { fileId: 2, value: 'a' }]).then(record('first'))
		void save([{ fileId: 1, value: 'b' }]).then(record('second'))
		sender.fail(0, error)
		await flushPromises()
		expect(results).toEqual([])

		sender.finish(1)
		await flushPromises()
		expect(results).toEqual([['second', { ok: true }], ['first', { ok: false, error, unsaved: [{ fileId: 2, value: 'a' }] }]])
	})

	// spec: SERIES-005.19
	it('answers the failed saves newest first, each with its own rows', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const first = new Error('first down')
		const second = new Error('second down')

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		void save([{ fileId: 1, value: 'b' }]).then(record('second'))
		void save([{ fileId: 2, value: 'x' }]).then(record('third'))
		sender.fail(0, first)
		await flushPromises()
		sender.fail(1, second)
		await flushPromises()

		expect(results).toEqual([
			['third', { ok: false, error: second, unsaved: [{ fileId: 2, value: 'x' }] }],
			['second', { ok: false, error: second, unsaved: [{ fileId: 1, value: 'b' }] }],
			['first', { ok: false, error: first, unsaved: [{ fileId: 1, value: 'a' }] }],
		])
	})

	// spec: SERIES-005.19
	it('sends at once again when the queue went idle', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })

		void save([{ fileId: 1, value: 'a' }])
		sender.finish(0)
		await flushPromises()
		void save([{ fileId: 1, value: 'b' }])

		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }], [{ fileId: 1, value: 'b' }]])
	})

	it('merges the waiting rows by the key it is given', async () => {
		interface State { seriesId: string, state: string }
		const sent: State[][] = []
		let finish = () => {}
		const save = saveQueue((rows: readonly State[]) => new Promise<void>((resolve) => {
			sent.push([...rows])
			finish = resolve
		}), { key: (row) => row.seriesId })

		void save([{ seriesId: 'a', state: 'kept' }])
		void save([{ seriesId: 'b', state: 'kept' }, { seriesId: 'c', state: 'kept' }])
		void save([{ seriesId: 'b', state: 'dissolved' }])
		finish()
		await flushPromises()

		expect(sent).toEqual([[{ seriesId: 'a', state: 'kept' }], [{ seriesId: 'b', state: 'dissolved' }, { seriesId: 'c', state: 'kept' }]])
	})

	it('waits the seconds a limited save asks for and sends the same rows again', async () => {
		const sender = fakeSender()
		const waits: { seconds: number, resolve: () => void }[] = []
		const save = saveQueue(sender.send, { key: byFileId, wait: (seconds) => new Promise((resolve) => waits.push({ seconds, resolve })) })
		const { results, record } = recorder()

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		sender.fail(0, new RateLimitedError(7))
		await flushPromises()
		void save([{ fileId: 1, value: 'b' }]).then(record('second'))
		expect(waits.map(({ seconds }) => seconds)).toEqual([7])
		expect(sender.sent).toHaveLength(1)

		waits[0]!.resolve()
		await flushPromises()
		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }], [{ fileId: 1, value: 'a' }]])
		sender.finish(1)
		await flushPromises()
		expect(sender.sent[2]).toEqual([{ fileId: 1, value: 'b' }])
		expect(results).toEqual([['first', { ok: true }]])
	})

	// spec: XMP-003.56
	it('waits at most 60 s however long a limited save asks for', async () => {
		const sender = fakeSender()
		const waits: { seconds: number, resolve: () => void }[] = []
		const save = saveQueue(sender.send, { key: byFileId, wait: (seconds) => new Promise((resolve) => waits.push({ seconds, resolve })) })

		void save([{ fileId: 1, value: 'a' }])
		sender.fail(0, new RateLimitedError(600))
		await flushPromises()

		expect(waits.map(({ seconds }) => seconds)).toEqual([60])
	})

	it('answers a limited save as failed when it is given no wait', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const limited = new RateLimitedError(7)

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		sender.fail(0, limited)
		await flushPromises()

		expect(results).toEqual([['first', { ok: false, error: limited, unsaved: [{ fileId: 1, value: 'a' }] }]])
		expect(sender.sent).toHaveLength(1)
	})

	it('does not wait after a failure the server did not limit', async () => {
		const sender = fakeSender()
		const waits: number[] = []
		const save = saveQueue(sender.send, { key: byFileId, wait: async (seconds) => void waits.push(seconds) })
		const { results, record } = recorder()
		const error = new Error('down')

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		sender.fail(0, error)
		await flushPromises()

		expect(waits).toEqual([])
		expect(results).toEqual([['first', { ok: false, error, unsaved: [{ fileId: 1, value: 'a' }] }]])
	})

	// spec: XMP-008.19
	it('counts the rows waiting or sent, coalesced per key, back to 0 once saved', async () => {
		const sender = fakeSender()
		const counts: number[] = []
		const save = saveQueue(sender.send, { key: byFileId, onPending: (rows) => counts.push(rows) })

		void save([{ fileId: 1, value: 'a' }, { fileId: 2, value: 'a' }])
		for (let step = 0; step < 100; step++) {
			void save([{ fileId: 1, value: String(step) }])
		}
		expect(save.pending()).toBe(3)

		sender.finish(0)
		await flushPromises()
		expect(save.pending()).toBe(1)
		sender.finish(1)
		await flushPromises()

		expect(save.pending()).toBe(0)
		expect(counts).toEqual([2, ...Array<number>(100).fill(3), 1, 0])
	})

	// spec: XMP-008.19
	it('counts a failed save back to 0 once it is answered for its take-back', async () => {
		const sender = fakeSender()
		const counts: number[] = []
		const save = saveQueue(sender.send, { key: byFileId, onPending: (rows) => counts.push(rows) })
		const { results, record } = recorder()

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		sender.fail(0, new Error('down'))
		await flushPromises()

		expect(results).toHaveLength(1)
		expect(save.pending()).toBe(0)
		expect(counts).toEqual([1, 0])
	})

	// spec: XMP-008.19
	it('still counts a save that waits out a rate limit', async () => {
		const sender = fakeSender()
		const waits: (() => void)[] = []
		const save = saveQueue(sender.send, { key: byFileId, wait: () => new Promise((resolve) => waits.push(resolve)) })

		void save([{ fileId: 1, value: 'a' }])
		sender.fail(0, new RateLimitedError(7))
		await flushPromises()
		expect(waits).toHaveLength(1)
		expect(save.pending()).toBe(1)

		waits[0]!()
		await flushPromises()
		sender.finish(1)
		await flushPromises()
		expect(save.pending()).toBe(0)
	})

	// spec: XMP-008.20
	it('sends the waiting rows at once on a flush now, in keepalive requests of at most KEEPALIVE_ROWS, and never again', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const waiting = Array.from({ length: 1000 }, (_, index) => ({ fileId: index + 2, value: 'w' }))

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		void save(waiting).then(record('waiting'))
		save.flushNow()
		save.flushNow()

		expect(sender.sent.map((rows) => rows.length)).toEqual([1, KEEPALIVE_ROWS, KEEPALIVE_ROWS, 1000 - 2 * KEEPALIVE_ROWS, 1])
		expect(sender.keepalive).toEqual([false, true, true, true, true])
		expect(sender.sent.slice(1, 4).flat()).toEqual(waiting)
		expect(sender.sent[4]).toEqual([{ fileId: 1, value: 'a' }])
		expect(save.pending()).toBe(1001)

		sender.finish(0)
		await flushPromises()
		expect(sender.sent).toHaveLength(5)
		expect(results).toEqual([['first', { ok: true }]])

		;[1, 2, 3].forEach((index) => sender.finish(index))
		await flushPromises()
		expect(results).toEqual([['first', { ok: true }], ['waiting', { ok: true }]])
		expect(sender.sent).toHaveLength(5)
		expect(save.pending()).toBe(0)
	})

	// spec: XMP-008.20
	it('keeps the keepalive requests of a flush now within the quota together and leaves the rest queued for the next save', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const bytesOf = (rows: readonly Row[]) => rows.reduce((sum, row) => sum + new TextEncoder().encode(JSON.stringify(row)).length, 0)
		const waiting = Array.from({ length: 1000 }, (_, index) => ({ fileId: index + 2, value: 'w'.repeat(200) }))
		expect(bytesOf(waiting)).toBeGreaterThan(KEEPALIVE_QUOTA)

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		void save(waiting).then(record('waiting'))
		save.flushNow()

		const keepalive = sender.sent.slice(1)
		expect(bytesOf(keepalive.flat())).toBeLessThanOrEqual(KEEPALIVE_QUOTA)
		const left = waiting.slice(keepalive.flat().length)
		expect(left.length).toBeGreaterThan(0)
		expect(keepalive.flat()).toEqual(waiting.slice(0, keepalive.flat().length))
		expect(save.pending()).toBe(1001)

		sender.finish(0)
		keepalive.forEach((_, index) => sender.finish(index + 1))
		await flushPromises()
		expect(sender.sent.slice(keepalive.length + 1)).toEqual([left])
		expect(sender.keepalive.at(-1)).toBe(false)
		expect(results).toEqual([['first', { ok: true }]])

		sender.finish(sender.sent.length - 1)
		await flushPromises()
		expect(results).toEqual([['first', { ok: true }], ['waiting', { ok: true }]])
		expect(save.pending()).toBe(0)
	})

	// spec: XMP-008.20
	it.each([['fill it', 0, 402], ['pass it by one byte', 1, 401]])('measures the rows and requests as they are sent when they %s', (_name, over, fitting) => {
		const sender = fakeSender()
		const envelope = 100
		// 402 rows go in two requests, so two envelopes count.
		const last = KEEPALIVE_QUOTA - 2 * envelope - 401 * 10 + over
		const save = saveQueue(sender.send, { key: byFileId, rowBytes: ({ fileId }) => (fileId === 403 ? last : 10), requestBytes: envelope })

		void save([{ fileId: 1, value: 'a' }])
		void save(Array.from({ length: 402 }, (_, index) => ({ fileId: index + 2, value: 'w' })))
		save.flushNow()

		const [first, second, again] = sender.sent.slice(1)
		expect([first!.length, second!.length]).toEqual([KEEPALIVE_ROWS, fitting - KEEPALIVE_ROWS])
		expect(again).toBeUndefined()
	})

	// spec: XMP-008.20
	it('counts the envelope of a repeated save against what the waiting rows left', () => {
		const repeats = (requestBytes: number) => {
			const sender = fakeSender()
			const save = saveQueue(sender.send, { key: byFileId, rowBytes: () => KEEPALIVE_QUOTA / 4, requestBytes })
			void save([{ fileId: 1, value: 'a' }])
			void save([{ fileId: 2, value: 'b' }])
			save.flushNow()
			return sender.sent.slice(2)
		}

		expect(repeats(KEEPALIVE_QUOTA / 4)).toEqual([[{ fileId: 1, value: 'a' }]])
		expect(repeats(KEEPALIVE_QUOTA / 4 + 1)).toEqual([])
	})

	// spec: XMP-008.20
	it('answers a split flush with the rows of the part that failed', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const waiting = Array.from({ length: 1000 }, (_, index) => ({ fileId: index + 2, value: 'w'.repeat(200) }))
		const error = new Error('refused')

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		void save(waiting).then(record('waiting'))
		save.flushNow()
		const count = sender.sent.length - 1
		sender.finish(0)
		for (let index = 1; index <= count; index++) {
			sender.finish(index)
		}
		await flushPromises()
		sender.fail(sender.sent.length - 1, error)
		await flushPromises()

		const stored = sender.sent.slice(1, count + 1).flat().length
		expect(results.at(-1)).toEqual(['waiting', { ok: false, error, unsaved: waiting.slice(stored) }])
	})

	// spec: XMP-008.20
	it('sends nothing on a flush now with no rows at all, and sends the rows in flight again as keepalive', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })

		save.flushNow()
		expect(sender.sent).toEqual([])
		void save([{ fileId: 1, value: 'a' }])
		save.flushNow()

		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }], [{ fileId: 1, value: 'a' }]])
		expect(sender.keepalive).toEqual([false, true])
	})

	// spec: XMP-008.20
	it('shares the keepalive quota between the waiting rows and the rows sent again, the waiting rows first', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const bytesOf = (rows: readonly Row[]) => rows.reduce((sum, row) => sum + new TextEncoder().encode(JSON.stringify(row)).length, 0)
		const big = { fileId: 1, value: 'a'.repeat(200) }
		const waiting = Array.from({ length: 273 }, (_, index) => ({ fileId: index + 2, value: 'w'.repeat(200) }))
		expect(bytesOf(waiting)).toBeLessThanOrEqual(KEEPALIVE_QUOTA)
		expect(bytesOf(waiting) + bytesOf([big])).toBeGreaterThan(KEEPALIVE_QUOTA)

		void save([big])
		void save(waiting)
		save.flushNow()

		const keepalive = sender.sent.slice(1)
		expect(keepalive.flat()).toEqual(waiting)
		expect(bytesOf(keepalive.flat())).toBeLessThanOrEqual(KEEPALIVE_QUOTA)
	})

	// spec: XMP-008.20
	it('holds the rows queued after a flush now until its requests answer', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })

		void save([{ fileId: 1, value: 'a' }])
		void save([{ fileId: 1, value: 'b' }])
		save.flushNow()
		void save([{ fileId: 1, value: 'c' }])
		sender.finish(0)
		await flushPromises()
		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }], [{ fileId: 1, value: 'b' }]])

		sender.finish(1)
		await flushPromises()
		expect(sender.sent).toEqual([[{ fileId: 1, value: 'a' }], [{ fileId: 1, value: 'b' }], [{ fileId: 1, value: 'c' }]])
		expect(sender.keepalive).toEqual([false, true, false])
	})

	// spec: XMP-008.20
	it('answers the rows of a failed keepalive request as unsaved and the others as saved', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()
		const error = new Error('gone')
		const many = Array.from({ length: KEEPALIVE_ROWS + 1 }, (_, index) => ({ fileId: index + 2, value: 'w' }))

		void save([{ fileId: 1, value: 'a' }]).then(record('first'))
		void save(many.slice(0, KEEPALIVE_ROWS)).then(record('full'))
		void save(many.slice(KEEPALIVE_ROWS)).then(record('last'))
		save.flushNow()
		sender.finish(0)
		sender.finish(1)
		sender.fail(2, error)
		await flushPromises()

		expect(results).toEqual([['first', { ok: true }], ['last', { ok: false, error, unsaved: many.slice(KEEPALIVE_ROWS) }], ['full', { ok: false, error, unsaved: [] }]])
		expect(save.pending()).toBe(0)
	})

	// spec: XMP-008.27
	it('flushes three decisions on two files as one keepalive batch beside the save in flight, each row once', async () => {
		const sender = fakeSender()
		const save = saveQueue(sender.send, { key: byFileId })
		const { results, record } = recorder()

		void save([{ fileId: 1, value: 'rejected' }]).then(record('first'))
		void save([{ fileId: 1, value: 'picked' }]).then(record('second'))
		void save([{ fileId: 2, value: 'rejected' }]).then(record('third'))
		expect(save.pending()).toBe(3)
		save.flushNow()
		save.flushNow()

		expect(sender.sent).toEqual([[{ fileId: 1, value: 'rejected' }], [{ fileId: 1, value: 'picked' }, { fileId: 2, value: 'rejected' }]])
		expect(sender.keepalive).toEqual([false, true])
		sender.finish(0)
		sender.finish(1)
		await flushPromises()
		expect(results).toEqual([['first', { ok: true }], ['second', { ok: true }], ['third', { ok: true }]])
		expect(sender.sent).toHaveLength(2)
		expect(save.pending()).toBe(0)
	})

	// spec: XMP-008.27
	it('still sends the other requests of a flush when one fails, and reports only the failed rows once they answer', async () => {
		const sender = fakeSender()
		const reported: unknown[] = []
		const save = saveQueue(sender.send, { key: byFileId, onResendFailed: (error) => reported.push(error) })
		const { results, record } = recorder()
		const error = new Error('refused')

		void save([{ fileId: 1, value: 'rejected' }]).then(record('first'))
		void save([{ fileId: 2, value: 'rejected' }]).then(record('second'))
		void save([{ fileId: 2, value: 'picked' }]).then(record('third'))
		save.flushNow()

		expect(sender.sent).toEqual([[{ fileId: 1, value: 'rejected' }], [{ fileId: 2, value: 'picked' }], [{ fileId: 1, value: 'rejected' }]])
		expect(sender.keepalive).toEqual([false, true, true])
		sender.fail(1, error)
		sender.finish(2)
		sender.finish(0)
		await flushPromises()

		expect(results).toEqual([['first', { ok: true }], ['third', { ok: false, error, unsaved: [{ fileId: 2, value: 'picked' }] }], ['second', { ok: false, error, unsaved: [{ fileId: 2, value: 'rejected' }] }]])
		expect(reported).toEqual([])
		expect(save.pending()).toBe(0)
	})
})
