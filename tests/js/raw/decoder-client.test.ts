// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecoderFailure } from '../../../src/raw/decoder/protocol.ts'

import { describe, expect, it, vi } from 'vitest'
import { createDecoderClient, DecoderError } from '../../../src/raw/decoder/protocol.ts'
import { fakeDecoder, fileOf, LinkedWorker, METADATA, mosaicOf, ScriptedWorker } from './decoder-fakes.ts'

/** The options of an open nobody aborts. */
const quiet = () => ({ signal: new AbortController().signal, onProgress: () => {} })

/** A client with every worker it started. */
function scripted() {
	const workers: ScriptedWorker[] = []
	const client = createDecoderClient(() => {
		workers.push(new ScriptedWorker())
		return workers.at(-1)!
	})
	return { client, workers }
}

/** The error an open is rejected with. */
const errorOf = (opened: Promise<unknown>) => opened.then(() => expect.unreachable('the open succeeded'), (error: unknown) => error)

/** Expects the typed error with `code`. */
async function expectFailure(opened: Promise<unknown>, code: DecoderFailure) {
	const error = await errorOf(opened)
	expect(error).toBeInstanceOf(DecoderError)
	expect(error).toHaveProperty('code', code)
	return error
}

describe('createDecoderClient', () => {
	it('reports loading and decoding, then gives the picture, through the worker\'s side', async () => {
		const story: string[] = []
		const client = createDecoderClient(() => new LinkedWorker(async () => fakeDecoder()))

		const picture = await client.open(fileOf(5), { signal: new AbortController().signal, onProgress: (phase) => story.push(phase) })

		expect(story).toEqual(['loading', 'decoding'])
		expect(picture).toEqual({ metadata: METADATA, mosaic: mosaicOf(5) })
	})

	it('gives a mosaic that a second open leaves alone', async () => {
		const client = createDecoderClient(() => new LinkedWorker(async () => fakeDecoder()))

		const first = await client.open(fileOf(5), quiet())
		const second = await client.open(fileOf(6), quiet())

		expect(second.mosaic).toEqual(mosaicOf(6))
		expect(first.mosaic).toEqual(mosaicOf(5))
	})

	it('transfers the file, which detaches the caller\'s buffer', async () => {
		const { client, workers } = scripted()
		const file = fileOf(5)

		const opened = client.open(file, quiet())

		expect(workers[0]!.posted).toHaveLength(1)
		expect(workers[0]!.posted[0]!.transfer).toEqual([file])
		expect(file.byteLength).toBe(0)
		workers[0]!.succeed(5)
		await opened
	})

	it('rejects a file whose buffer was transferred before and runs the next one', async () => {
		const { client, workers } = scripted()
		const used = fileOf(5)
		structuredClone(used, { transfer: [used] })

		const error = await expectFailure(client.open(used, quiet()), 'module-failed')
		expect(error).toHaveProperty('cause.name', 'DataCloneError')

		const next = client.open(fileOf(6), quiet())
		workers.at(-1)!.succeed(6)
		expect((await next).mosaic).toEqual(mosaicOf(6))
	})

	it('ends the worker when the running job is aborted, starts a new one for the next and ignores the old one', async () => {
		const { client, workers } = scripted()
		const abort = new AbortController()
		const onProgress = vi.fn()
		const aborted = client.open(fileOf(5), { signal: abort.signal, onProgress })
		workers[0]!.answer({ kind: 'progress', id: workers[0]!.lastId, phase: 'decoding' })

		abort.abort()
		await expectFailure(aborted, 'aborted')
		expect(workers[0]!.terminated).toBe(1)

		const next = client.open(fileOf(6), quiet())
		expect(workers).toHaveLength(2)
		workers[0]!.answer({ kind: 'progress', id: workers[0]!.lastId, phase: 'decoding' })
		workers[0]!.succeed(5)
		workers[0]!.onerror?.(new ErrorEvent('error', { message: 'late crash' }))
		workers[1]!.succeed(6)

		expect((await next).mosaic).toEqual(mosaicOf(6))
		expect(onProgress.mock.calls).toEqual([['decoding']])
		expect(workers.map(({ terminated }) => terminated)).toEqual([1, 0])
	})

	it('rejects an open that is aborted before the start, without a worker', async () => {
		const { client, workers } = scripted()
		const file = fileOf(5)

		await expectFailure(client.open(file, { ...quiet(), signal: AbortSignal.abort() }), 'aborted')

		expect(workers).toEqual([])
		expect(file.byteLength).toBe(1)
	})

	it('does nothing on an abort after the end and keeps the worker', async () => {
		const { client, workers } = scripted()
		const abort = new AbortController()
		const first = client.open(fileOf(5), { ...quiet(), signal: abort.signal })
		workers[0]!.succeed(5)
		await first

		const second = client.open(fileOf(6), quiet())
		abort.abort()
		workers[0]!.succeed(6)

		expect((await second).mosaic).toEqual(mosaicOf(6))
		expect(workers).toHaveLength(1)
		expect(workers[0]!.terminated).toBe(0)
	})

	it('runs three opens one at a time, in order', async () => {
		const { client, workers } = scripted()
		const ended: number[] = []
		const opened = [5, 6, 7].map((first) => client.open(fileOf(first), quiet()).then(({ mosaic }) => ended.push(mosaic[0]!)))

		for (const first of [5, 6, 7]) {
			expect(workers[0]!.posted).toHaveLength(first - 4)
			workers[0]!.succeed(first)
		}
		await Promise.all(opened)

		expect(ended).toEqual([5, 6, 7])
		expect(workers).toHaveLength(1)
	})

	it('drops an aborted open that waits, keeps its file and leaves the running one alone', async () => {
		const { client, workers } = scripted()
		const abort = new AbortController()
		const file = fileOf(6)
		const running = client.open(fileOf(5), quiet())
		const waiting = client.open(file, { ...quiet(), signal: abort.signal })
		const last = client.open(fileOf(7), quiet())

		abort.abort()
		await expectFailure(waiting, 'aborted')
		workers[0]!.succeed(5)
		workers[0]!.succeed(7)

		expect((await running).mosaic).toEqual(mosaicOf(5))
		expect((await last).mosaic).toEqual(mosaicOf(7))
		expect(workers[0]!.posted).toHaveLength(2)
		expect(workers[0]!.terminated).toBe(0)
		expect(file.byteLength).toBe(1)
	})

	it.each(['not-raw', 'unsupported-camera', 'damaged', 'out-of-memory', 'module-failed'] as const)('rejects with the worker\'s %s and its cause, and keeps the worker for the next open', async (code) => {
		const { client, workers } = scripted()
		const cause = new Error('from the engine')
		const failed = client.open(fileOf(5), quiet())
		workers[0]!.answer({ kind: 'error', id: workers[0]!.lastId, code, cause })
		expect(await expectFailure(failed, code)).toHaveProperty('cause', cause)

		const next = client.open(fileOf(6), quiet())
		workers[0]!.succeed(6)

		expect((await next).mosaic).toEqual(mosaicOf(6))
		expect(workers).toHaveLength(1)
	})

	it('loads the module again after it failed to load', async () => {
		const load = vi.fn(async () => fakeDecoder()).mockRejectedValueOnce(new TypeError('Failed to fetch'))
		const client = createDecoderClient(() => new LinkedWorker(load))

		const error = await expectFailure(client.open(fileOf(5), quiet()), 'module-failed')
		expect(error).toHaveProperty('cause.message', 'Failed to fetch')

		expect((await client.open(fileOf(6), quiet())).mosaic).toEqual(mosaicOf(6))
	})

	it.each([
		['crashes', (worker: ScriptedWorker) => worker.onerror?.(new ErrorEvent('error', { message: 'boom' })), 'The decoder worker crashed: boom'],
		['sends an answer that cannot be read', (worker: ScriptedWorker) => worker.onmessageerror?.(new MessageEvent('messageerror')), 'The answer of the decoder worker could not be read'],
	])('ends a worker that %s, with module-failed, and starts a new one for the waiting open', async (_name, breakIt, text) => {
		const { client, workers } = scripted()
		const failed = client.open(fileOf(5), quiet())
		const waiting = client.open(fileOf(6), quiet())

		breakIt(workers[0]!)
		expect(await expectFailure(failed, 'module-failed')).toHaveProperty('cause.message', text)
		workers[1]!.succeed(6)

		expect((await waiting).mosaic).toEqual(mosaicOf(6))
		expect(workers.map(({ terminated }) => terminated)).toEqual([1, 0])
	})

	it('replaces a worker that crashes while nothing runs', async () => {
		const { client, workers } = scripted()
		const first = client.open(fileOf(5), quiet())
		workers[0]!.succeed(5)
		await first

		workers[0]!.onerror?.(new ErrorEvent('error', { message: 'boom' }))
		const next = client.open(fileOf(6), quiet())
		workers[1]!.succeed(6)

		expect((await next).mosaic).toEqual(mosaicOf(6))
		expect(workers[0]!.terminated).toBe(1)
	})

	it('rejects with module-failed when the worker cannot be started and tries again', async () => {
		const refused = new Error('no worker')
		const worker = new ScriptedWorker()
		const start = vi.fn(() => worker).mockImplementationOnce(() => {
			throw refused
		})
		const client = createDecoderClient(start)

		expect(await expectFailure(client.open(fileOf(5), quiet()), 'module-failed')).toHaveProperty('cause', refused)

		const next = client.open(fileOf(6), quiet())
		worker.succeed(6)
		expect((await next).mosaic).toEqual(mosaicOf(6))
	})

	it('close ends the worker and rejects the running and the waiting opens with aborted', async () => {
		const { client, workers } = scripted()
		const running = client.open(fileOf(5), quiet())
		const waiting = client.open(fileOf(6), quiet())

		client.close()

		await expectFailure(running, 'aborted')
		await expectFailure(waiting, 'aborted')
		expect(workers.map(({ terminated, posted }) => [terminated, posted.length])).toEqual([[1, 1]])
	})

	it('close without a worker does nothing, and the next open starts one', async () => {
		const { client, workers } = scripted()

		client.close()
		const opened = client.open(fileOf(5), quiet())
		workers[0]!.succeed(5)

		expect((await opened).mosaic).toEqual(mosaicOf(5))
	})
})
