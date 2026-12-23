// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Hand-written stand-ins for the decoder and its Web Worker.
import type { RawDecoder, RawPicture } from '../../../src/raw/decoder/module.ts'
import type { DecoderAnswer, DecoderRequest, WorkerLike } from '../../../src/raw/decoder/protocol.ts'
import type { DecoderPort } from '../../../src/raw/decoder/worker.ts'

import { serveDecoder } from '../../../src/raw/decoder/worker.ts'
import { readSample } from './samples.ts'

/** A message as it was posted, before the browser takes the transferred buffers away. */
export interface Posted<T> {
	readonly message: T
	readonly transfer: readonly Transferable[]
}

export const METADATA = readSample('lossless').metadata
const MOSAIC_LENGTH = 4

/** A decoder whose mosaic is a view of one memory that every open overwrites with the file's first byte, as the module's is. */
export function fakeDecoder(): RawDecoder & { readonly memory: Uint16Array, closed: number } {
	const memory = new Uint16Array(MOSAIC_LENGTH * 2)
	return {
		memory,
		closed: 0,
		async open(file): Promise<RawPicture> {
			const mosaic = memory.subarray(0, MOSAIC_LENGTH)
			mosaic.fill(file[0] ?? 0)
			return { metadata: METADATA, mosaic }
		},
		close() {
			this.closed++
		},
	}
}

/** The mosaic fakeDecoder gives for a file that starts with `first`. */
export const mosaicOf = (first: number) => new Uint16Array(MOSAIC_LENGTH).fill(first)

/** A file of one byte. */
export const fileOf = (first: number) => Uint8Array.of(first).buffer

/** A worker the test answers for by hand. */
export class ScriptedWorker implements WorkerLike {
	onmessage: WorkerLike['onmessage'] = null
	onerror: WorkerLike['onerror'] = null
	onmessageerror: WorkerLike['onmessageerror'] = null
	readonly posted: Posted<DecoderRequest>[] = []
	terminated = 0

	postMessage(message: DecoderRequest, { transfer }: { transfer: Transferable[] }): void {
		this.posted.push({ message, transfer })
		structuredClone(message, { transfer })
	}

	terminate(): void {
		this.terminated++
	}

	/** The id of the last request. */
	get lastId(): number {
		return this.posted.at(-1)!.message.id
	}

	answer(data: DecoderAnswer): void {
		this.onmessage?.(new MessageEvent('message', { data }))
	}

	/** Fails as an uncaught error does; Node 24 has no ErrorEvent to construct. */
	crash(message: string): void {
		this.onerror?.({ message } as ErrorEvent)
	}

	/** Answers the last request with fakeDecoder's picture for `first`. */
	succeed(first: number): void {
		this.answer({ kind: 'result', id: this.lastId, metadata: METADATA, mosaic: mosaicOf(first) })
	}
}

/** The worker's side of the wire: records what is answered. */
export class RecordingPort implements DecoderPort {
	onmessage: DecoderPort['onmessage'] = null
	readonly posted: Posted<DecoderAnswer>[] = []
	readonly #wanted: { readonly count: number, readonly done: () => void }[] = []

	postMessage(message: DecoderAnswer, { transfer }: { transfer: Transferable[] }): void {
		// Throws for what a browser cannot send either.
		structuredClone(message)
		this.posted.push({ message, transfer })
		this.#wanted.filter(({ count }) => count === this.ended).forEach(({ done }) => done())
	}

	/** How many jobs have a last answer. */
	get ended(): number {
		return this.posted.filter(({ message }) => message.kind !== 'progress').length
	}

	/** Resolves once `count` jobs have their last answer. */
	async jobsEnded(count: number): Promise<void> {
		if (this.ended < count) {
			await new Promise<void>((done) => this.#wanted.push({ count, done }))
		}
	}

	request(data: DecoderRequest): void {
		this.onmessage?.(new MessageEvent('message', { data }))
	}

	/** Every answer as `<id> <kind or phase or code>`. */
	get story(): string[] {
		return this.posted.map(({ message }) => {
			const what = message.kind === 'progress' ? message.phase : message.kind === 'error' ? message.code : message.kind
			return `${message.id} ${what}`
		})
	}
}

/** A worker that runs serveDecoder, with messages cloned and buffers transferred as between two threads. */
export class LinkedWorker implements WorkerLike {
	onmessage: WorkerLike['onmessage'] = null
	onerror: WorkerLike['onerror'] = null
	onmessageerror: WorkerLike['onmessageerror'] = null
	#ended = false
	readonly #port: DecoderPort = {
		onmessage: null,
		postMessage: (message, options) => {
			const data = structuredClone(message, options)
			queueMicrotask(() => this.#ended || this.onmessage?.(new MessageEvent('message', { data })))
		},
	}

	constructor(loadDecoder: () => Promise<RawDecoder>) {
		serveDecoder(this.#port, loadDecoder)
	}

	postMessage(message: DecoderRequest, options: { transfer: Transferable[] }): void {
		const data = structuredClone(message, options)
		queueMicrotask(() => this.#port.onmessage?.(new MessageEvent('message', { data })))
	}

	terminate(): void {
		this.#ended = true
	}
}
