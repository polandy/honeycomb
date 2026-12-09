// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureId } from './picture-id.ts'
import type { ChunkLimits } from './request-chunks.ts'
import type { TrashFailure, TrashRequestFile, TrashResponseFile } from './trash-report.ts'

import { isUnkeptFailure, MOVED_RESULTS, serverFailure, SIBLING_SKIPPED, STAYED_RESULTS, TRASH_STOPS } from './trash-report.ts'

/** Trash requests start at 1 picture and double up to 10 and 500 files, one in flight: the trash bin locks per user (ADR 0093). */
export const DELETE_QUEUE_LIMITS: ChunkLimits = { first: 1, pictures: 10, files: 500, inFlight: 1 }

/** One picture of a delete run: its folder, every file with its ETag, and its size. */
export interface QueuedPicture {
	readonly id: PictureId
	readonly folder: string
	readonly files: readonly TrashRequestFile[]
	readonly bytes: number
}

/** Where a picture is: waiting, in the request in flight, or answered. */
export const PICTURE_STATE = { queued: 'queued', sent: 'sent', moved: 'moved', skipped: 'skipped', unkept: 'unkept', failed: 'failed' } as const

/** One of the states of `PICTURE_STATE`. */
export type PictureState = (typeof PICTURE_STATE)[keyof typeof PICTURE_STATE]

/** How a run ended (APP-005.4). */
export const QUEUE_END = { done: 'done', partial: 'partial', stopped: 'stopped', failed: 'failed' } as const

/** One of the ends of `QUEUE_END`. */
export type QueueEnd = (typeof QUEUE_END)[keyof typeof QUEUE_END]

/** A picture in the queue; `reason` says why it was skipped, kept or failed, `unkept` the files the trash bin would not keep. */
export interface QueueEntry {
	readonly picture: QueuedPicture
	readonly state: PictureState
	readonly reason: TrashFailure | null
	readonly unkept: readonly PictureId[]
}

/** Every delete run of the tab as one queue: its pictures in order, the requests sent since it (re)started, Stop, and the time its answers took. */
export interface DeleteQueue {
	readonly runId: string
	readonly entries: readonly QueueEntry[]
	readonly sentChunks: number
	readonly stopping: boolean
	readonly answeredMs: number
	readonly answeredPictures: number
}

/** How a failure reason counts in a folder. */
export interface ReasonCount {
	readonly reason: TrashFailure
	readonly count: number
}

/** The count of one folder of the run, with why its photos failed. */
export interface FolderProgress {
	readonly folder: string
	readonly total: number
	readonly done: number
	readonly moved: number
	readonly failed: number
	readonly reasons: readonly ReasonCount[]
}

/** The counts of the whole run and of each folder in the order queued; `files` and `bytes` are those moved. */
export interface QueueProgress {
	readonly total: number
	readonly done: number
	readonly moved: number
	readonly skipped: number
	readonly unkept: number
	readonly failed: number
	readonly files: number
	readonly bytes: number
	readonly folders: readonly FolderProgress[]
}

/** The states a picture is not sent again from, whatever a later delete lists. */
const HELD: ReadonlySet<PictureState> = new Set([PICTURE_STATE.queued, PICTURE_STATE.sent, PICTURE_STATE.moved])
const UNANSWERED: ReadonlySet<PictureState> = new Set([PICTURE_STATE.queued, PICTURE_STATE.sent])

/** A queue of the pictures, none sent yet. */
export function createQueue(runId: string, pictures: readonly QueuedPicture[]): DeleteQueue {
	return appendPictures({ runId, entries: [], sentChunks: 0, stopping: false, answeredMs: 0, answeredPictures: 0 }, pictures)
}

/** The queue with a further delete's pictures; one queued, sent or moved is not added twice, a skipped or failed one is queued again with its fresh files, and Stop is lifted. */
export function appendPictures(queue: DeleteQueue, pictures: readonly QueuedPicture[]): DeleteQueue {
	const held = new Set(queue.entries.filter(({ state }) => HELD.has(state)).flatMap(({ picture }) => fileIds(picture)))
	const fresh = pictures.filter((picture) => {
		const ids = fileIds(picture)
		if (ids.some((id) => held.has(id))) {
			return false
		}
		ids.forEach((id) => held.add(id))
		return true
	})
	const replaced = new Set(fresh.flatMap(fileIds))
	return {
		...queue,
		stopping: false,
		entries: [...queue.entries.filter(({ picture }) => !fileIds(picture).some((id) => replaced.has(id))), ...fresh.map(queued)],
	}
}

/** The queue without the queued pictures holding any of the files (Keep); a picture in flight stays with the server's check. */
export function keepPictures(queue: DeleteQueue, kept: readonly PictureId[]): DeleteQueue {
	const ids = new Set(kept)
	return { ...queue, entries: queue.entries.filter(({ picture, state }) => state !== PICTURE_STATE.queued || !fileIds(picture).some((id) => ids.has(id))) }
}

/** The queue asked to send no further request. */
export function stopQueue(queue: DeleteQueue): DeleteQueue {
	return { ...queue, stopping: true }
}

/** The pictures of the next request within the limits; none while one is in flight, once stopping or when nothing is queued. */
export function nextChunk(queue: DeleteQueue, limits: ChunkLimits = DELETE_QUEUE_LIMITS): QueuedPicture[] {
	if (queue.stopping || queue.entries.some(({ state }) => state === PICTURE_STATE.sent)) {
		return []
	}
	const most = Math.min(limits.pictures, (limits.first ?? limits.pictures) * 2 ** queue.sentChunks)
	const chunk: QueuedPicture[] = []
	let files = 0
	for (const { picture } of queue.entries.filter(({ state }) => state === PICTURE_STATE.queued)) {
		if (chunk.length > 0 && (chunk.length >= most || files + picture.files.length > limits.files)) {
			break
		}
		chunk.push(picture)
		files += picture.files.length
	}
	return chunk
}

/** The queue with the pictures in the request in flight. */
export function markSent(queue: DeleteQueue, ids: readonly PictureId[]): DeleteQueue {
	return { ...update(queue, ids, PICTURE_STATE.queued, (entry) => ({ ...entry, state: PICTURE_STATE.sent })), sentChunks: queue.sentChunks + 1 }
}

/** The queue with the answer of the request in flight: each picture moved, skipped, unkept or failed with its reason. */
export function answerChunk(queue: DeleteQueue, ids: readonly PictureId[], answer: readonly (readonly TrashResponseFile[])[], elapsedMs: number): DeleteQueue {
	const results = new Map(answer.flat().map(({ fileId, result }) => [fileId, result]))
	return {
		...update(queue, ids, PICTURE_STATE.sent, (entry) => answered(entry, entry.picture.files.map(({ fileId }) => ({ fileId, result: results.get(fileId) ?? TRASH_STOPS.failed })))),
		answeredMs: queue.answeredMs + elapsedMs,
		answeredPictures: queue.answeredPictures + ids.length,
	}
}

/** The queue with the request in flight taken back unanswered, to be sent again after a wait. */
export function requeueChunk(queue: DeleteQueue, ids: readonly PictureId[]): DeleteQueue {
	return update(queue, ids, PICTURE_STATE.sent, (entry) => ({ ...entry, state: PICTURE_STATE.queued }))
}

/** The queue with the request in flight failed for `reason`. */
export function failChunk(queue: DeleteQueue, ids: readonly PictureId[], reason: TrashFailure): DeleteQueue {
	return update(queue, ids, PICTURE_STATE.sent, (entry) => ({ ...entry, state: PICTURE_STATE.failed, reason }))
}

/** The queue with every queued picture failed for `reason`, after the run ended early. */
export function endRest(queue: DeleteQueue, reason: TrashFailure): DeleteQueue {
	return { ...queue, entries: queue.entries.map((entry) => (entry.state === PICTURE_STATE.queued ? { ...entry, state: PICTURE_STATE.failed, reason } : entry)) }
}

/** The queue with the unkept pictures holding any of the files queued again, only their unkept files, each marked permanent (ADR 0036). */
export function deletePermanently(queue: DeleteQueue, confirmed: readonly PictureId[]): DeleteQueue {
	const ids = new Set(confirmed)
	return {
		...queue,
		entries: queue.entries.map((entry) => {
			if (entry.state !== PICTURE_STATE.unkept || !entry.unkept.some((id) => ids.has(id))) {
				return entry
			}
			const files = entry.picture.files.filter(({ fileId }) => entry.unkept.includes(fileId)).map((file): TrashRequestFile => ({ ...file, permanent: true }))
			return queued({ ...entry.picture, files })
		}),
	}
}

/** The failed pictures, to be listed afresh for Try again. */
export function failedPictures(queue: DeleteQueue): QueuedPicture[] {
	return queue.entries.filter(({ state }) => state === PICTURE_STATE.failed).map(({ picture }) => picture)
}

/** The queue for Try again: the failed pictures queued with their fresh listing, a failed one no longer listed skipped, from 1 picture again. */
export function retryFailed(queue: DeleteQueue, relisted: readonly QueuedPicture[]): DeleteQueue {
	const listed = new Set(relisted.flatMap(fileIds))
	const entries = queue.entries.map((entry) => (entry.state === PICTURE_STATE.failed && !fileIds(entry.picture).some((id) => listed.has(id)) ? { ...entry, state: PICTURE_STATE.skipped } : entry))
	return { ...appendPictures({ ...queue, entries }, relisted), sentChunks: 0 }
}

/** Whether the run still has a request in flight or one to send. */
export function isQueueRunning(queue: DeleteQueue): boolean {
	return queue.entries.some(({ state }) => state === PICTURE_STATE.sent) || nextChunk(queue).length > 0
}

/** How a run that is no longer running ended: stopped with pictures left, partial or failed with failures, else done. */
export function queueEnd(queue: DeleteQueue): QueueEnd {
	const count = (state: PictureState) => queue.entries.filter((entry) => entry.state === state).length
	if (queue.stopping && count(PICTURE_STATE.queued) > 0) {
		return QUEUE_END.stopped
	}
	if (count(PICTURE_STATE.failed) === 0) {
		return QUEUE_END.done
	}
	return count(PICTURE_STATE.moved) > 0 ? QUEUE_END.partial : QUEUE_END.failed
}

/** The counts of the run and of each folder. */
export function queueProgress(queue: DeleteQueue): QueueProgress {
	const moved = queue.entries.filter(({ state }) => state === PICTURE_STATE.moved)
	const folders = [...new Set(queue.entries.map(({ picture }) => picture.folder))]
	return {
		...counts(queue.entries),
		files: moved.reduce((sum, { picture }) => sum + picture.files.length, 0),
		bytes: moved.reduce((sum, { picture }) => sum + picture.bytes, 0),
		folders: folders.map((folder) => folderProgress(folder, queue.entries.filter(({ picture }) => picture.folder === folder))),
	}
}

/** The time left at the pace of the answered requests, from `minPictures` answered on; waits and pauses do not count. */
export function remainingMs(queue: DeleteQueue, minPictures: number): number | null {
	const left = queue.entries.filter(({ state }) => UNANSWERED.has(state)).length
	if (left === 0 || queue.answeredPictures < Math.max(minPictures, 1)) {
		return null
	}
	return Math.round(queue.answeredMs / queue.answeredPictures * left)
}

/** A picture waiting to be sent. */
function queued(picture: QueuedPicture): QueueEntry {
	return { picture, state: PICTURE_STATE.queued, reason: null, unkept: [] }
}

/** The ids of a picture's files. */
function fileIds(picture: QueuedPicture): PictureId[] {
	return picture.files.map(({ fileId }) => fileId)
}

/** The queue with `change` applied to the entries of the ids in state `from`. */
function update(queue: DeleteQueue, ids: readonly PictureId[], from: PictureState, change: (entry: QueueEntry) => QueueEntry): DeleteQueue {
	const chosen = new Set(ids)
	return { ...queue, entries: queue.entries.map((entry) => (entry.state === from && chosen.has(entry.picture.id) ? change(entry) : entry)) }
}

/** A sent picture after its files' results: skipped if one stayed, unkept if the trash bin would not keep one, moved if all left, else failed with the first real reason. */
function answered(entry: QueueEntry, files: readonly TrashResponseFile[]): QueueEntry {
	const stayed = files.find(({ result }) => STAYED_RESULTS.has(result))
	if (stayed !== undefined) {
		return { ...entry, state: PICTURE_STATE.skipped, reason: serverFailure(stayed.result) }
	}
	const unkept = files.filter(({ result }) => isUnkeptFailure(result))
	if (unkept.length > 0) {
		return { ...entry, state: PICTURE_STATE.unkept, reason: serverFailure(unkept[0]!.result), unkept: unkept.map(({ fileId }) => fileId) }
	}
	const left = files.filter(({ result }) => !MOVED_RESULTS.has(result))
	if (left.length === 0) {
		return { ...entry, state: PICTURE_STATE.moved }
	}
	const cause = left.find(({ result }) => result !== SIBLING_SKIPPED) ?? left[0]!
	return { ...entry, state: PICTURE_STATE.failed, reason: serverFailure(cause.result) }
}

/** The counts of the entries by state; `done` is every answered one. */
function counts(entries: readonly QueueEntry[]) {
	const of = (state: PictureState) => entries.filter((entry) => entry.state === state).length
	return { total: entries.length, done: entries.filter(({ state }) => !UNANSWERED.has(state)).length, moved: of(PICTURE_STATE.moved), skipped: of(PICTURE_STATE.skipped), unkept: of(PICTURE_STATE.unkept), failed: of(PICTURE_STATE.failed) }
}

/** One folder's counts and the reasons its photos failed, in the order first met. */
function folderProgress(folder: string, entries: readonly QueueEntry[]): FolderProgress {
	const reasons = new Map<TrashFailure, number>()
	entries.filter(({ state }) => state === PICTURE_STATE.failed).forEach(({ reason }) => reasons.set(reason!, (reasons.get(reason!) ?? 0) + 1))
	const { total, done, moved, failed } = counts(entries)
	return { folder, total, done, moved, failed, reasons: [...reasons].map(([reason, count]) => ({ reason, count })) }
}
