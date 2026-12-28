// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The messages between the page and the decoder worker, and the page's side of them.
import type { DecodeErrorCode, RawPicture } from './module.ts'

const OPEN = 'open'
const ABORT_EVENT = 'abort'
/** The kinds of the answers that carry no picture. */
export const PROGRESS = 'progress'
export const ERROR = 'error'
/** The phase before the module is ready. */
export const LOADING = 'loading'
/** The failures beside the decoder's own refusals. */
export const ABORTED = 'aborted'
export const MODULE_FAILED = 'module-failed'

/** Why an open gave no picture: the decoder's refusal, an abort, or a module or worker that failed. */
export type DecoderFailure = DecodeErrorCode | typeof ABORTED | typeof MODULE_FAILED

/** What a running open is doing: getting the module ready, or unpacking the file. */
export type DecodePhase = typeof LOADING | 'decoding'

/** Asks for one file; its buffer is transferred. */
export interface OpenRequest {
	readonly kind: typeof OPEN
	readonly id: number
	readonly file: ArrayBuffer
}

/** Drops an open that has not begun to decode. */
export interface AbortRequest {
	readonly kind: 'abort'
	readonly id: number
}

/** What the page sends. */
export type DecoderRequest = OpenRequest | AbortRequest

/** The last answer to an open that gave no picture. */
export interface ErrorAnswer {
	readonly kind: typeof ERROR
	readonly id: number
	readonly code: DecoderFailure
	readonly cause?: unknown
}

/** What the worker sends: `progress` twice, then one `result` or `error`; the mosaic's buffer is transferred. */
export type DecoderAnswer
	= | { readonly kind: typeof PROGRESS, readonly id: number, readonly phase: DecodePhase }
		| { readonly kind: 'result', readonly id: number } & RawPicture
		| ErrorAnswer

/** An open that gave no picture; `cause` is for the log. */
export class DecoderError extends Error {
	constructor(readonly code: DecoderFailure, options?: ErrorOptions) {
		super(code, options)
		this.name = 'DecoderError'
	}
}

/** The part of a Web Worker the client uses. */
export interface WorkerLike {
	onmessage: ((event: MessageEvent<DecoderAnswer>) => void) | null
	onerror: ((event: ErrorEvent) => void) | null
	onmessageerror: ((event: MessageEvent) => void) | null
	postMessage(request: DecoderRequest, options: { transfer: Transferable[] }): void
	terminate(): void
}

/** How an open is followed and stopped. */
export interface OpenOptions {
	readonly signal: AbortSignal
	readonly onProgress: (phase: DecodePhase) => void
}

/** Decodes RAW files in a worker, one at a time and in order. */
export interface DecoderClient {
	/** Decodes `file`, whose buffer is detached when its turn comes; rejects with a DecoderError. */
	open(file: ArrayBuffer, options: OpenOptions): Promise<RawPicture>
	/** Ends the worker, which returns its memory, and aborts every open; a later open starts a new one. */
	close(): void
}

/** An open that runs or waits. */
interface Job extends OpenOptions {
	readonly id: number
	readonly file: ArrayBuffer
	readonly resolve: (picture: RawPicture) => void
	readonly reject: (error: DecoderError) => void
	readonly onAbort: () => void
}

/** The page's side: starts the worker with the first open and a new one after an abort or a crash. */
export function createDecoderClient(startWorker: () => WorkerLike): DecoderClient {
	const waiting: Job[] = []
	let running: Job | null = null
	let worker: WorkerLike | null = null
	let nextId = 0

	/** Ends the worker; a running decode cannot be interrupted any other way. */
	function endWorker() {
		worker?.terminate()
		worker = null
	}

	/** Takes the job off the client; the caller settles its promise. */
	function release(job: Job) {
		job.signal.removeEventListener(ABORT_EVENT, job.onAbort)
		if (running === job) {
			running = null
		} else {
			waiting.splice(waiting.indexOf(job), 1)
		}
	}

	/** Ends the worker and fails the running job with what broke it. */
	function crash(cause: unknown) {
		endWorker()
		if (running !== null) {
			const job = running
			release(job)
			job.reject(new DecoderError(MODULE_FAILED, { cause }))
		}
		runNext()
	}

	/** Passes an answer of the worker on to the running job. */
	function receive(job: Job, answer: DecoderAnswer) {
		if ('phase' in answer) {
			job.onProgress(answer.phase)
			return
		}
		release(job)
		if ('code' in answer) {
			job.reject(new DecoderError(answer.code, { cause: answer.cause }))
		} else {
			job.resolve({ metadata: answer.metadata, mosaic: answer.mosaic })
		}
		runNext()
	}

	/** Starts a worker; once it is ended, nothing it still sends counts. */
	function connect(): WorkerLike {
		const started = startWorker()
		const crashed = (cause: Error) => {
			if (worker === started) {
				crash(cause)
			}
		}
		started.onmessage = ({ data }) => {
			if (running?.id === data.id) {
				receive(running, data)
			}
		}
		started.onerror = ({ message }) => crashed(new Error(`The decoder worker crashed: ${message}`))
		started.onmessageerror = () => crashed(new Error('The answer of the decoder worker could not be read'))
		return started
	}

	/** Starts the longest waiting job unless one runs. */
	function runNext() {
		const job = waiting[0]
		if (running !== null || job === undefined) {
			return
		}
		waiting.shift()
		running = job
		try {
			worker ??= connect()
			worker.postMessage({ kind: OPEN, id: job.id, file: job.file }, { transfer: [job.file] })
		} catch (cause) {
			crash(cause)
		}
	}

	/** Rejects the job with `aborted`, ending the worker when it is the running one. */
	function abort(job: Job) {
		if (running === job) {
			endWorker()
		}
		release(job)
		job.reject(new DecoderError(ABORTED))
	}

	return {
		open: (file, { signal, onProgress }) => new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(new DecoderError(ABORTED))
				return
			}
			const job: Job = {
				id: nextId++,
				file,
				signal,
				onProgress,
				resolve,
				reject,
				onAbort: () => {
					abort(job)
					runNext()
				},
			}
			signal.addEventListener(ABORT_EVENT, job.onAbort)
			waiting.push(job)
			runNext()
		}),
		close() {
			const jobs = running === null ? [...waiting] : [running, ...waiting]
			endWorker()
			jobs.forEach(abort)
		},
	}
}
