// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RawDecoder } from '../../../src/raw/decoder/module.ts'

import { describe, expect, it, vi } from 'vitest'
import { DecodeError } from '../../../src/raw/decoder/module.ts'
import { serveDecoder } from '../../../src/raw/decoder/worker.ts'
import { fakeDecoder, fileOf, METADATA, mosaicOf, RecordingPort } from './decoder-fakes.ts'

/** A port served by `load`. */
function serve(load: () => Promise<RawDecoder>): RecordingPort {
	const port = new RecordingPort()
	serveDecoder(port, load)
	return port
}

describe('serveDecoder', () => {
	it('answers an open with loading, decoding and the picture, in this order', async () => {
		const port = serve(async () => fakeDecoder())

		port.request({ kind: 'open', id: 7, file: fileOf(5) })
		await port.jobsEnded(1)

		expect(port.posted.map(({ message }) => message)).toEqual([
			{ kind: 'progress', id: 7, phase: 'loading' },
			{ kind: 'progress', id: 7, phase: 'decoding' },
			{ kind: 'result', id: 7, metadata: METADATA, mosaic: mosaicOf(5) },
		])
	})

	it('hands over a copy of the mosaic that the next open does not change', async () => {
		const decoder = fakeDecoder()
		const port = serve(async () => decoder)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		await port.jobsEnded(1)
		const { message, transfer } = port.posted.at(-1)!
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		await port.jobsEnded(2)

		expect([...decoder.memory.subarray(0, 4)]).toEqual([...mosaicOf(6)])
		expect(message).toHaveProperty('mosaic', mosaicOf(5))
		expect(message.kind === 'result' && transfer.length === 1 && transfer[0] === message.mosaic.buffer).toBe(true)
		expect(transfer[0]).not.toBe(decoder.memory.buffer)
	})

	it('frees the picture in the module after each copy', async () => {
		const decoder = fakeDecoder()
		const port = serve(async () => decoder)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		await port.jobsEnded(1)

		expect(decoder.closed).toBe(1)
	})

	it('decodes two requests one after the other with one module', async () => {
		const load = vi.fn(async () => fakeDecoder())
		const port = serve(load)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		await port.jobsEnded(2)

		expect(port.story).toEqual(['0 loading', '0 decoding', '0 result', '1 loading', '1 decoding', '1 result'])
		expect(load).toHaveBeenCalledTimes(1)
	})

	it('drops a job aborted while the module loads and runs the next one', async () => {
		let loaded = (_decoder: RawDecoder) => {}
		const port = serve(() => new Promise((resolve) => {
			loaded = resolve
		}))
		const decoder = fakeDecoder()
		const open = vi.spyOn(decoder, 'open')

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		await vi.waitFor(() => expect(port.story).toEqual(['0 loading']))
		port.request({ kind: 'abort', id: 0 })
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		loaded(decoder)
		await port.jobsEnded(2)

		expect(port.story).toEqual(['0 loading', '0 aborted', '1 loading', '1 decoding', '1 result'])
		expect(open.mock.calls.map(([file]) => file[0])).toEqual([6])
	})

	it('ignores an abort of a job that has ended or never was', async () => {
		const port = serve(async () => fakeDecoder())

		port.request({ kind: 'abort', id: 1 })
		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		await port.jobsEnded(1)
		port.request({ kind: 'abort', id: 0 })
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		await port.jobsEnded(2)

		expect(port.story).toEqual(['0 loading', '0 decoding', '0 result', '1 loading', '1 decoding', '1 result'])
	})

	it.each(['not-raw', 'unsupported-camera', 'damaged', 'out-of-memory'] as const)('answers the decoder\'s %s with the same code and its cause, then takes the next file', async (code) => {
		const cause = new RangeError('from the engine')
		const decoder = fakeDecoder()
		vi.spyOn(decoder, 'open').mockRejectedValueOnce(new DecodeError(code, { cause }))
		const port = serve(async () => decoder)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		await port.jobsEnded(2)

		expect(port.posted.map(({ message }) => message)).toContainEqual({ kind: 'error', id: 0, code, cause })
		expect(port.story.at(-1)).toBe('1 result')
	})

	it('answers any other failure with module-failed and the failure as the cause', async () => {
		const failure = new TypeError('metadata ends early')
		const decoder = fakeDecoder()
		vi.spyOn(decoder, 'open').mockRejectedValueOnce(failure)
		const port = serve(async () => decoder)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		await port.jobsEnded(1)

		expect(port.posted.at(-1)!.message).toEqual({ kind: 'error', id: 0, code: 'module-failed', cause: failure })
	})

	it.each([
		['damaged', (cause: unknown) => new DecodeError('damaged', { cause })],
		['module-failed', (cause: unknown) => cause],
	] as const)('answers %s when the cause cannot be sent, names its kind and takes the next file', async (code, failureOf) => {
		const decoder = fakeDecoder()
		vi.spyOn(decoder, 'open').mockRejectedValueOnce(failureOf(() => {}))
		const port = serve(async () => decoder)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		await port.jobsEnded(2)

		expect(port.story).toEqual(['0 loading', '0 decoding', `0 ${code}`, '1 loading', '1 decoding', '1 result'])
		expect(port.posted[2]!.message).toHaveProperty('cause', new Error('A cause that cannot be sent: [object Function]'))
	})

	it('answers a copy the browser grants no memory for with out-of-memory and still frees the picture', async () => {
		const refused = new RangeError('Array buffer allocation failed')
		const decoder = fakeDecoder()
		const mosaic = mosaicOf(5)
		mosaic.slice = () => {
			throw refused
		}
		vi.spyOn(decoder, 'open').mockResolvedValueOnce({ metadata: METADATA, mosaic })
		const port = serve(async () => decoder)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		await port.jobsEnded(1)

		expect(port.posted.at(-1)!.message).toEqual({ kind: 'error', id: 0, code: 'out-of-memory', cause: refused })
		expect(decoder.closed).toBe(1)
	})

	it('answers a module that does not load with module-failed and loads it again for the next open', async () => {
		const offline = new TypeError('Failed to fetch')
		const load = vi.fn(async () => fakeDecoder()).mockRejectedValueOnce(offline)
		const port = serve(load)

		port.request({ kind: 'open', id: 0, file: fileOf(5) })
		port.request({ kind: 'open', id: 1, file: fileOf(6) })
		await port.jobsEnded(2)

		expect(port.posted[1]!.message).toEqual({ kind: 'error', id: 0, code: 'module-failed', cause: offline })
		expect(port.story).toEqual(['0 loading', '0 module-failed', '1 loading', '1 decoding', '1 result'])
		expect(load).toHaveBeenCalledTimes(2)
	})
})
