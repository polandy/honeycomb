// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RawDecoder, RawPicture } from './module.ts'
import type { DecoderAnswer, DecoderRequest, ErrorAnswer, OpenRequest } from './protocol.ts'

import { DecodeError } from './module.ts'
import { ABORTED, ERROR, LOADING, MODULE_FAILED, PROGRESS } from './protocol.ts'

const OUT_OF_MEMORY = 'out-of-memory'

/** The part of a worker's global scope the decoder uses. */
export interface DecoderPort {
	onmessage: ((event: MessageEvent<DecoderRequest>) => void) | null
	postMessage(answer: DecoderAnswer, options: { transfer: Transferable[] }): void
}

/** The mosaic outside the module's memory, so it can be transferred and outlives the next open. */
function copyMosaic({ mosaic }: RawPicture): Uint16Array<ArrayBuffer> {
	try {
		return mosaic.slice()
	} catch (cause) {
		// A copy can only fail for want of memory.
		throw new DecodeError(OUT_OF_MEMORY, { cause })
	}
}

/** The answer to an open that failed. */
function failure(id: number, error: unknown): ErrorAnswer {
	return error instanceof DecodeError
		? { kind: ERROR, id, code: error.code, cause: error.cause }
		: { kind: ERROR, id, code: MODULE_FAILED, cause: error }
}

/** Answers the requests that arrive at `port`, one file at a time; `loadDecoder` runs until it succeeds once. */
export function serveDecoder(port: DecoderPort, loadDecoder: () => Promise<RawDecoder>): void {
	const pending = new Set<number>()
	let decoder: RawDecoder | null = null
	let lastJob = Promise.resolve()

	const answer = (message: DecoderAnswer, transfer: Transferable[] = []) => port.postMessage(message, { transfer })

	/** Answers a failure; a cause the browser cannot send is replaced by its kind, so the open always ends. */
	function answerFailure(id: number, error: unknown) {
		const failed = failure(id, error)
		try {
			answer(failed)
		} catch {
			answer({ ...failed, cause: new Error(`A cause that cannot be sent: ${Object.prototype.toString.call(failed.cause)}`) })
		}
	}

	/** Decodes the file and hands over its picture. */
	async function decode(ready: RawDecoder, { id, file }: OpenRequest) {
		const picture = await ready.open(new Uint8Array(file))
		try {
			const mosaic = copyMosaic(picture)
			answer({ kind: 'result', id, metadata: picture.metadata, mosaic }, [mosaic.buffer])
		} finally {
			ready.close()
		}
	}

	/** Runs one open to its last answer. */
	async function run(request: OpenRequest) {
		const { id } = request
		try {
			answer({ kind: PROGRESS, id, phase: LOADING })
			decoder ??= await loadDecoder()
			if (!pending.has(id)) {
				answer({ kind: ERROR, id, code: ABORTED })
				return
			}
			answer({ kind: PROGRESS, id, phase: 'decoding' })
			await decode(decoder, request)
		} catch (error) {
			answerFailure(id, error)
		} finally {
			pending.delete(id)
		}
	}

	port.onmessage = ({ data }) => {
		if (!('file' in data)) {
			pending.delete(data.id)
			return
		}
		pending.add(data.id)
		lastJob = lastJob.then(() => run(data))
	}
}
