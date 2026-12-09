// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DeleteQueue, QueuedPicture, QueueEnd } from './delete-queue.ts'
import type { PictureId } from './picture-id.ts'
import type { TrashRequestFile, TrashResponseFile } from './trash-report.ts'

import { answerChunk, appendPictures, deletePermanently, endRest, failChunk, keepPictures, markSent, nextChunk, PICTURE_STATE, QUEUE_END, queueEnd, requeueChunk, retryFailed, stopQueue } from './delete-queue.ts'
import { MAX_RETRY_AFTER_SECONDS, RateLimitedError } from './retry-after.ts'
import { RequestTimeoutError } from './timed-request.ts'
import { TRASH_STOPS } from './trash-report.ts'

/** How often one chunk is sent while the server limits it; the last `429` fails it (DELETE-005.31). */
export const LIMITED_TRIES = 3
/** After this many failed requests in a row no further chunk is sent (DELETE-005.32). */
export const FAILURES_IN_ROW = 3

/** What the run asks of the page: the trash endpoint with `expect: rejected`, a wait, the clock, and where each change goes. */
export interface DeleteRunHooks {
	readonly send: (pictures: readonly (readonly TrashRequestFile[])[]) => Promise<TrashResponseFile[][]>
	readonly wait: (seconds: number) => Promise<void>
	readonly now: () => number
	readonly changed: (queue: DeleteQueue) => void
	/** The seconds of a wait the server asked for, `null` once it is over. */
	readonly waiting?: (seconds: number | null) => void
	/** Asks whether to delete for good the files the trash bin would not keep (ADR 0036); without it they stay. */
	readonly confirmPermanent?: (fileIds: readonly PictureId[]) => Promise<boolean>
	/** Whether an error ends the run at once, such as `403 protected` (DELETE-005.33). */
	readonly ends?: (error: unknown) => boolean
}

/** How a run ended, the queue at its end, and the error that ended it early, if any. */
export interface DeleteRunOutcome {
	readonly queue: DeleteQueue
	readonly end: QueueEnd
	readonly error: unknown
}

/** One delete run of the tab: the queue, what changes it while it runs, and the run itself. */
export interface DeleteRun {
	queue(): DeleteQueue
	append(pictures: readonly QueuedPicture[]): void
	keep(fileIds: readonly PictureId[]): void
	stop(): void
	retry(relisted: readonly QueuedPicture[]): void
	/** Sends the queue to its end; while it runs, the same promise. */
	run(): Promise<DeleteRunOutcome>
}

/** A chunk's answer and how long it took, the error that failed it, or `null` when Stop ended its wait. */
type Sent = { readonly answer: TrashResponseFile[][], readonly elapsedMs: number } | { readonly error: unknown } | null

/** A delete run over the queue with one request in flight, 429 waits, failed chunks and Stop (ADR 0093). */
export function createDeleteRun(start: DeleteQueue, hooks: DeleteRunHooks): DeleteRun {
	let queue = start
	let active = false
	let latest: Promise<DeleteRunOutcome> | null = null
	let wake = () => {}

	/** Keeps and tells the queue's next state. */
	function set(next: DeleteQueue) {
		queue = next
		hooks.changed(queue)
	}

	/** Sends one chunk until it is answered, fails or Stop ends a wait. */
	async function sendChunk(chunk: readonly QueuedPicture[]): Promise<Sent> {
		for (let tries = 1; ; tries++) {
			const startedAt = hooks.now()
			try {
				const answer = await hooks.send(chunk.map(({ files }) => files))
				return { answer, elapsedMs: hooks.now() - startedAt }
			} catch (error) {
				if (!(error instanceof RateLimitedError) || tries >= LIMITED_TRIES) {
					return { error }
				}
				const seconds = Math.min(error.seconds, MAX_RETRY_AFTER_SECONDS)
				hooks.waiting?.(seconds)
				await Promise.race([hooks.wait(seconds), new Promise<void>((resume) => {
					wake = resume
				})])
				hooks.waiting?.(null)
				if (queue.stopping) {
					return null
				}
			}
		}
	}

	/** Asks for the files of the chunk the trash bin would not keep and queues them again on yes. */
	async function askUnkept(ids: readonly PictureId[]) {
		const unkept = queue.entries.filter(({ picture, state }) => state === PICTURE_STATE.unkept && ids.includes(picture.id)).flatMap((entry) => entry.unkept)
		if (unkept.length > 0 && hooks.confirmPermanent !== undefined && await hooks.confirmPermanent(unkept)) {
			set(deletePermanently(queue, unkept))
		}
	}

	/** Sends chunk after chunk until none is left, Stop, too many failures in a row or an error that ends the run. */
	async function drive(): Promise<DeleteRunOutcome> {
		let failures = 0
		let error: unknown = null
		let fatal = false
		active = true
		try {
			for (let chunk = nextChunk(queue); chunk.length > 0; chunk = nextChunk(queue)) {
				const ids = chunk.map(({ id }) => id)
				set(markSent(queue, ids))
				const sent = await sendChunk(chunk)
				if (sent === null) {
					set(requeueChunk(queue, ids))
				} else if ('answer' in sent) {
					failures = 0
					set(answerChunk(queue, ids, sent.answer, sent.elapsedMs))
					await askUnkept(ids)
				} else {
					set(failChunk(queue, ids, sent.error instanceof RequestTimeoutError ? TRASH_STOPS.noAnswer : TRASH_STOPS.failed))
					fatal = hooks.ends?.(sent.error) === true
					if (fatal || ++failures >= FAILURES_IN_ROW) {
						error = sent.error
						set(endRest(queue, TRASH_STOPS.notSent))
					}
				}
			}
			return { queue, end: fatal ? QUEUE_END.failed : queueEnd(queue), error }
		} finally {
			active = false
		}
	}

	return {
		queue: () => queue,
		append: (pictures) => set(appendPictures(queue, pictures)),
		keep: (fileIds) => set(keepPictures(queue, fileIds)),
		stop: () => {
			set(stopQueue(queue))
			wake()
		},
		retry: (relisted) => set(retryFailed(queue, relisted)),
		run: () => (active ? latest! : (latest = drive())),
	}
}
