// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { ADAPTIVE_BATCHES, CHUNK_LIMITS, inChunks, nextBatchSize, PACK_LIMITS, packRequests, requestChunks, ROWS_PER_REQUEST, SAVE_PACK_LIMITS, sendInChunks, SIDECAR_REQUEST_BYTES, stoppedResults, TRASH_CHUNK_LIMITS } from '../../../src/logic/request-chunks.ts'
import { RequestTimeoutError } from '../../../src/logic/timed-request.ts'

const LIMITS = { pictures: 2, files: 4 }
const answer = async (chunk: readonly (readonly number[])[]) => chunk.map((files) => files.map((file) => `done-${file}`))

describe('requestChunks', () => {
	// spec: DELETE-002.13, MOVE-004.17
	it('cuts after the picture limit and before a picture that would pass the file limit, never inside a picture', () => {
		expect(requestChunks([[1, 2], [3], [4, 5, 6], [7], [8, 9, 10, 11, 12]], LIMITS)).toEqual([
			[[1, 2], [3]],
			[[4, 5, 6], [7]],
			[[8, 9, 10, 11, 12]],
		])
	})

	it('sends nothing for no pictures and keeps the default limits inside the endpoints\' 500 files', () => {
		expect(requestChunks([], LIMITS)).toEqual([])
		expect(CHUNK_LIMITS).toEqual({ first: 5, pictures: 50, files: 500 })
	})

	// spec: DELETE-002.13, MOVE-004.17
	it('starts with a small request and doubles each next one up to the picture limit, so the count moves early', () => {
		const pictures = Array.from({ length: 12 }, (_, index) => [index])

		expect(requestChunks(pictures, { first: 1, pictures: 4, files: 500 }).map((chunk) => chunk.length)).toEqual([1, 2, 4, 4, 1])
	})
})

describe('sendInChunks', () => {
	// spec: DELETE-002.13, MOVE-004.17
	it('sends the chunks one after another, joins the answers in order and counts the pictures sent', async () => {
		const sent: number[][][] = []
		const progress: number[] = []

		const result = await sendInChunks([[1, 2], [3], [4]], async (chunk) => {
			sent.push(chunk.map((files) => [...files]))
			return answer(chunk)
		}, (done) => progress.push(done), LIMITS)

		expect(sent).toEqual([[[1, 2], [3]], [[4]]])
		expect(progress).toEqual([0, 2, 3])
		expect(result).toEqual({ answers: [['done-1', 'done-2'], ['done-3'], ['done-4']], unanswered: [], unsent: [], failure: null })
	})

	// spec: DELETE-002.14, MOVE-004.18
	it('stops at the first failed request and returns what was answered, the pictures of the failed request and the whole pictures not sent', async () => {
		const error = new Error('timeout')
		let calls = 0

		const result = await sendInChunks([[1, 2], [3], [4, 5], [6]], async (chunk) => {
			calls++
			if (calls === 2) {
				throw error
			}
			return answer(chunk)
		}, () => undefined, LIMITS)

		expect(calls).toBe(2)
		expect(result).toEqual({ answers: [['done-1', 'done-2'], ['done-3']], unanswered: [[4, 5], [6]], unsent: [], failure: { error } })
	})
})

describe('sendInChunks: a stop in the middle', () => {
	// spec: DELETE-002.33, MOVE-004.29
	it('tells the pictures of the failed request from those of the requests after it', async () => {
		const error = new Error('timeout')
		let calls = 0

		const result = await sendInChunks([[1], [2], [3], [4]], async (chunk) => {
			calls++
			if (calls === 2) {
				throw error
			}
			return answer(chunk)
		}, () => undefined, { pictures: 1, files: 4 })

		expect(result).toEqual({ answers: [['done-1']], unanswered: [[2]], unsent: [[3], [4]], failure: { error } })
	})
})

describe('sendInChunks: Stop', () => {
	// spec: MOVE-004.38
	it('finishes the request in flight and leaves the pictures after it unsent, without a failure', async () => {
		let stopped = false

		const result = await sendInChunks([[1], [2], [3]], async (chunk) => {
			stopped = true
			return answer(chunk)
		}, () => undefined, { pictures: 1, files: 4 }, { stopped: () => stopped })

		expect(result).toEqual({ answers: [['done-1']], unanswered: [], unsent: [[2], [3]], failure: null })
	})

	// spec: MOVE-004.38
	it('sends everything when Stop is never pressed', async () => {
		const result = await sendInChunks([[1], [2]], answer, () => undefined, { pictures: 1, files: 4 }, { stopped: () => false })

		expect(result.answers).toEqual([['done-1'], ['done-2']])
		expect(result.unsent).toEqual([])
	})
})

describe('stoppedResults', () => {
	const file = (fileId: number) => ({ fileId })
	const REASONS = { noAnswer: 'noAnswer', notSent: 'notSent', failed: 'failed' } as const

	// spec: DELETE-002.33, MOVE-004.29
	it('maps the files of the failed request to the no-answer result after a timeout and those after it to not sent', () => {
		const stopped = { answers: [], unanswered: [[file(1), file(2)]], unsent: [[file(3)]], failure: { error: new RequestTimeoutError(90_000) } }

		expect([...stoppedResults(stopped, REASONS)]).toEqual([[1, 'noAnswer'], [2, 'noAnswer'], [3, 'notSent']])
	})

	// spec: DELETE-002.33, MOVE-004.29
	it('maps the files of a request that failed otherwise to the failed result, and nothing when nothing stopped', () => {
		const stopped = { answers: [], unanswered: [[file(1)]], unsent: [[file(3)]], failure: { error: new Error('Gateway Timeout') } }

		expect([...stoppedResults(stopped, REASONS)]).toEqual([[1, 'failed'], [3, 'notSent']])
		expect(stoppedResults({ answers: [], unanswered: [], unsent: [], failure: null }, REASONS).size).toBe(0)
	})
})

describe('packRequests', () => {
	const size = (item: number) => item

	// spec: XMP-003.32
	it('packs in the order given up to the count and the bytes, and sends an item over the bytes alone', () => {
		const limits = { items: 3, bytes: 10 }

		expect(packRequests([1, 2, 3, 4, 5, 6, 12, 1], size, limits)).toEqual([[1, 2, 3], [4, 5], [6], [12], [1]])
		expect(packRequests([0, 0, 0, 0], size, limits)).toEqual([[0, 0, 0], [0]])
		expect(packRequests([], size, limits)).toEqual([])
	})

	// spec: XMP-003.32
	it('keeps the server\'s 1,000 sidecars and 8 MiB by default', () => {
		expect(PACK_LIMITS).toEqual({ items: 1000, bytes: 8 * 1024 * 1024 })
		expect(packRequests(Array.from({ length: 1001 }, () => 0), size).map((pack) => pack.length)).toEqual([1000, 1])
	})

	// spec: XMP-002.19
	it('keeps a save pack at most half the server\'s 16 MiB request limit', () => {
		expect(SIDECAR_REQUEST_BYTES).toBe(16 * 1024 * 1024)
		expect(SAVE_PACK_LIMITS.bytes * 2).toBeLessThanOrEqual(SIDECAR_REQUEST_BYTES)
		expect(PACK_LIMITS.bytes * 2).toBeLessThanOrEqual(SIDECAR_REQUEST_BYTES)
	})

	// spec: XMP-003.53
	it('keeps a save pack far under the 64 KiB a keepalive body may carry', () => {
		expect(SAVE_PACK_LIMITS).toEqual({ items: 1000, bytes: 24 * 1024 })
		expect((SAVE_PACK_LIMITS.bytes * 4) / 3).toBeLessThan(64 * 1024)
	})
})

describe('inChunks', () => {
	// spec: DECISIONS-001.43, XMP-006.13
	it.each([[0, []], [1, [1]], [2000, [2000]], [2001, [2000, 1]], [5000, [2000, 2000, 1000]]])('cuts %i items into requests of %j', (count, sizes) => {
		const items = Array.from({ length: count }, (_, index) => index)

		const chunks = inChunks(items, ROWS_PER_REQUEST)

		expect(chunks.map((chunk) => chunk.length)).toEqual(sizes)
		expect(chunks.flat()).toEqual(items)
	})

	it('names the limit of 2,000 rows', () => {
		expect(ROWS_PER_REQUEST).toBe(2000)
	})
})

describe('nextBatchSize', () => {
	// spec: XMP-009.15
	it('doubles after a fast answer, keeps the size between, halves after a slow one', () => {
		expect(nextBatchSize(25, ADAPTIVE_BATCHES.fastMs - 1)).toBe(50)
		expect(nextBatchSize(50, ADAPTIVE_BATCHES.fastMs)).toBe(50)
		expect(nextBatchSize(50, ADAPTIVE_BATCHES.slowMs)).toBe(50)
		expect(nextBatchSize(100, ADAPTIVE_BATCHES.slowMs + 1)).toBe(50)
	})

	// spec: XMP-009.15
	it('stays between the first size and the most', () => {
		expect(ADAPTIVE_BATCHES).toMatchObject({ first: 25, most: CHUNK_LIMITS.files })
		expect(nextBatchSize(400, 0)).toBe(CHUNK_LIMITS.files)
		expect(nextBatchSize(CHUNK_LIMITS.files, 0)).toBe(CHUNK_LIMITS.files)
		expect(nextBatchSize(25, ADAPTIVE_BATCHES.slowMs + 1)).toBe(25)
		expect(nextBatchSize(31, ADAPTIVE_BATCHES.slowMs + 1)).toBe(25)
	})
})

describe('sendInChunks: requests in parallel', () => {
	/** A send that holds each request until the test answers or fails it, and records the most in flight. */
	function held() {
		const pending: { chunk: number[][], answer: () => void, fail: (error: unknown) => void }[] = []
		let inFlight = 0
		let most = 0
		const send = (chunk: readonly (readonly number[])[]) => new Promise<string[][]>((resolve, reject) => {
			inFlight++
			most = Math.max(most, inFlight)
			const settle = () => inFlight--
			pending.push({
				chunk: chunk.map((files) => [...files]),
				answer: () => (settle(), resolve(chunk.map((files) => files.map((file) => `done-${file}`)))),
				fail: (error) => (settle(), reject(error)),
			})
		})
		return { pending, send, most: () => most }
	}
	const ticks = async () => {
		for (let tick = 0; tick < 5; tick++) {
			await Promise.resolve()
		}
	}

	// spec: DELETE-002.40
	it('keeps at most the limit in flight, sends each picture once, counts each answer and joins the answers in order', async () => {
		const { pending, send, most } = held()
		const progress: number[] = []

		const running = sendInChunks([[1], [2], [3], [4], [5]], send, (done) => progress.push(done), { pictures: 1, files: 500, inFlight: 2 })
		await ticks()
		expect(pending.map(({ chunk }) => chunk)).toEqual([[[1]], [[2]]])
		pending[1]!.answer()
		await ticks()
		expect(pending.map(({ chunk }) => chunk)).toEqual([[[1]], [[2]], [[3]]])
		pending[0]!.answer()
		await ticks()
		pending[2]!.answer()
		await ticks()
		pending[3]!.answer()
		await ticks()
		pending[4]!.answer()
		const result = await running

		expect(most()).toBe(2)
		expect(pending.flatMap(({ chunk }) => chunk.flat())).toEqual([1, 2, 3, 4, 5])
		expect(progress).toEqual([0, 1, 2, 3, 4, 5])
		expect(result).toEqual({ answers: [['done-1'], ['done-2'], ['done-3'], ['done-4'], ['done-5']], unanswered: [], unsent: [], failure: null })
	})

	// spec: DELETE-002.41
	it('sends nothing more after a failure, waits for the requests in flight and keeps their answers', async () => {
		const { pending, send } = held()
		const error = new Error('Bad Gateway')

		const running = sendInChunks([[1], [2], [3], [4], [5]], send, () => undefined, { pictures: 1, files: 500, inFlight: 3 })
		await ticks()
		pending[0]!.fail(error)
		await ticks()
		pending[2]!.answer()
		await ticks()
		pending[1]!.answer()
		const result = await running

		expect(pending).toHaveLength(3)
		expect(result).toEqual({ answers: [['done-2'], ['done-3']], unanswered: [[1]], unsent: [[4], [5]], failure: { error } })
	})

	// spec: DELETE-002.41
	it('lists the pictures of every failed request in order and lets a timeout win, as its files may have changed', async () => {
		const { pending, send } = held()
		const timeout = new RequestTimeoutError(90_000)

		const running = sendInChunks([[1], [2], [3], [4]], send, () => undefined, { pictures: 1, files: 500, inFlight: 3 })
		await ticks()
		pending[2]!.fail(new Error('Bad Gateway'))
		await ticks()
		pending[0]!.fail(timeout)
		await ticks()
		pending[1]!.answer()
		const result = await running

		expect(result).toEqual({ answers: [['done-2']], unanswered: [[1], [3]], unsent: [[4]], failure: { error: timeout } })
		expect([...stoppedResults({ ...result, unanswered: [[{ fileId: 1 }], [{ fileId: 3 }]], unsent: [[{ fileId: 4 }]] }, { noAnswer: 'noAnswer', notSent: 'notSent', failed: 'failed' })]).toEqual([[1, 'noAnswer'], [3, 'noAnswer'], [4, 'notSent']])
	})

	// spec: DELETE-002.13, DELETE-002.40
	it('starts trash requests at 1 picture, doubles up to 10 within the endpoint\'s 500 files and runs 3 at once', () => {
		const pictures = Array.from({ length: 30 }, (_, index) => [index])

		expect(TRASH_CHUNK_LIMITS).toEqual({ first: 1, pictures: 10, files: 500, inFlight: 3 })
		expect(requestChunks(pictures, TRASH_CHUNK_LIMITS).map((chunk) => chunk.length)).toEqual([1, 2, 4, 8, 10, 5])
	})
})
