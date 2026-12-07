// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { RequestTimeoutError } from './timed-request.ts'

/** How many pictures and files one move or trash request carries at most. */
export interface ChunkLimits {
	/** The pictures of the first request, doubled for each next one up to `pictures`; `pictures` from the start without it. */
	readonly first?: number
	readonly pictures: number
	readonly files: number
	/** How many requests may be in flight at once; 1 without it. */
	readonly inFlight?: number
}

/** 5 pictures first, doubling up to 50, and the endpoints' 500 files, so a request ends well inside a timeout and the count moves early (ADR 0029). */
export const CHUNK_LIMITS: ChunkLimits = { first: 5, pictures: 50, files: 500 }

/** A request size that adapts to the answer time: `first` to start, doubled after an answer within `fastMs`, halved after one over `slowMs`, never below `first` nor above `most`. */
export interface AdaptiveBatches {
	readonly first: number
	readonly most: number
	readonly fastMs: number
	readonly slowMs: number
}

/** A request of these answers well inside a 30 s server limit at the measured 75 ms per trashed file (XMP-009.15). */
export const ADAPTIVE_BATCHES: AdaptiveBatches = { first: 25, most: CHUNK_LIMITS.files, fastMs: 5_000, slowMs: 15_000 }

/** The size of the next request after one of `size` answered in `elapsedMs`. */
export function nextBatchSize(size: number, elapsedMs: number, batches: AdaptiveBatches = ADAPTIVE_BATCHES): number {
	const next = elapsedMs < batches.fastMs ? size * 2 : elapsedMs > batches.slowMs ? Math.floor(size / 2) : size
	return Math.min(batches.most, Math.max(batches.first, next))
}

/** Trash requests start at 1 picture and stay at 10, 3 in flight: Nextcloud's own delete costs 50–90 ms a file, so the count moves within a second and often (ADR 0029). */
export const TRASH_CHUNK_LIMITS: ChunkLimits = { first: 1, pictures: 10, files: 500, inFlight: 3 }

/** How many of the pictures of a running send were answered. */
export interface SendProgress {
	readonly done: number
	readonly total: number
}

/** The answers in the order sent, the pictures of the request that failed, those of the requests never sent and the error that stopped the send, if any. */
export interface ChunkedAnswer<F, R> {
	readonly answers: R[][]
	readonly unanswered: (readonly F[])[]
	readonly unsent: (readonly F[])[]
	readonly failure: { readonly error: unknown } | null
}

/** The pictures cut into requests of whole pictures within the limits; a picture over the file limit goes alone. */
export function requestChunks<F>(pictures: readonly (readonly F[])[], limits: ChunkLimits = CHUNK_LIMITS): (readonly F[])[][] {
	const chunks: (readonly F[])[][] = []
	let files = 0
	for (const picture of pictures) {
		const last = chunks.at(-1)
		const most = Math.min(limits.pictures, (limits.first ?? limits.pictures) * 2 ** Math.max(chunks.length - 1, 0))
		if (last !== undefined && last.length < most && files + picture.length <= limits.files) {
			last.push(picture)
			files += picture.length
		} else {
			chunks.push([picture])
			files = picture.length
		}
	}
	return chunks
}

/** What a send tells and asks while it runs: each answer as it arrives, and whether to send no more. */
export interface SendHooks<F, R> {
	readonly answered?: (chunk: readonly (readonly F[])[], answer: readonly (readonly R[])[]) => void
	readonly stopped?: () => boolean
}

/** Sends the chunks, up to `inFlight` at once, and sends no more after the first failed request or once `stopped`; the requests in flight still count (ADR 0029). */
export async function sendInChunks<F, R>(
	pictures: readonly (readonly F[])[],
	send: (chunk: readonly (readonly F[])[]) => Promise<R[][]>,
	progress: (done: number) => void,
	limits: ChunkLimits = CHUNK_LIMITS,
	hooks: SendHooks<F, R> = {},
): Promise<ChunkedAnswer<F, R>> {
	const chunks = requestChunks(pictures, limits)
	const answers: (R[][] | undefined)[] = []
	const failures: { readonly index: number, readonly error: unknown }[] = []
	let next = 0
	let done = 0
	progress(done)
	/** Takes the next chunk while nothing failed, one request at a time. */
	async function work() {
		while (failures.length === 0 && next < chunks.length && hooks.stopped?.() !== true) {
			const index = next++
			try {
				answers[index] = await send(chunks[index]!)
			} catch (error) {
				failures.push({ index, error })
				continue
			}
			done += chunks[index]!.length
			hooks.answered?.(chunks[index]!, answers[index]!)
			progress(done)
		}
	}
	await Promise.all(Array.from({ length: Math.max(1, Math.min(limits.inFlight ?? 1, chunks.length)) }, work))
	const failed = failures.map(({ index }) => index).sort((a, b) => a - b)
	const failure = failures.find(({ error }) => error instanceof RequestTimeoutError) ?? failures.find(({ index }) => index === failed[0])
	return {
		answers: answers.flatMap((answer) => answer ?? []),
		unanswered: failed.flatMap((index) => chunks[index]!),
		unsent: chunks.slice(next).flat(),
		failure: failure === undefined ? null : { error: failure.error },
	}
}

/** What to say of a file whose request never answered: no answer in time, not sent, or failed. */
export interface StopReasons<R> {
	readonly noAnswer: R
	readonly notSent: R
	readonly failed: R
}

/** The result of each file a stopped send left without an answer, by file id: no answer after a timeout, failed after another error, not sent for the later requests. */
export function stoppedResults<R>(sent: ChunkedAnswer<{ readonly fileId: number }, unknown>, reasons: StopReasons<R>): Map<number, R> {
	const results = new Map<number, R>()
	const unanswered = sent.failure?.error instanceof RequestTimeoutError ? reasons.noAnswer : reasons.failed
	sent.unanswered.flat().forEach(({ fileId }) => results.set(fileId, unanswered))
	sent.unsent.flat().forEach(({ fileId }) => results.set(fileId, reasons.notSent))
	return results
}

/** How many items and bytes one sidecar request carries at most (ADR 0032). */
export const PACK_LIMITS = { items: 1000, bytes: 8 * 1024 * 1024 }

/** The most decoded sidecar bytes the server takes or answers in one request (XMP-002.19). */
export const SIDECAR_REQUEST_BYTES = 16 * 1024 * 1024

/** A save's packs stay small so several fit the `keepalive` quota (XMP-003.53). */
export const SAVE_PACK_LIMITS = { items: 1000, bytes: 24 * 1024 }

/** The browsers share 64 KiB of in-flight `keepalive` body per page and refuse requests past it; one save or flush stays under it (XMP-003.53, XMP-008.20). */
export const KEEPALIVE_QUOTA = 60 * 1024

/** The items cut, in order, into requests within the limits; an item over the bytes goes alone. */
export function packRequests<T>(items: readonly T[], sizeOf: (item: T) => number, limits = PACK_LIMITS): T[][] {
	const packs: T[][] = []
	let bytes = 0
	for (const item of items) {
		const size = sizeOf(item)
		const last = packs.at(-1)
		if (last !== undefined && last.length < limits.items && bytes + size <= limits.bytes) {
			last.push(item)
			bytes += size
		} else {
			packs.push([item])
			bytes = size
		}
	}
	return packs
}

/** How many rows or ids one XMP cache, flag or take-over request carries at most. */
export const ROWS_PER_REQUEST = 2000

/** How many rows one `keepalive` save of a hiding page carries at most, well under the browsers' 64 KiB body limit (XMP-008.20). */
export const KEEPALIVE_ROWS = 400

/** The items cut, in order, into requests of at most `size`. */
export function inChunks<T>(items: readonly T[], size: number): T[][] {
	return packRequests(items, () => 0, { items: size, bytes: 0 })
}
