// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { SkipReason } from './fresh-check.ts'
import type { PictureId } from './picture-id.ts'
import type { TrashMark } from './trash-mark.ts'
import type { TrashFailure, TrashRequestFile, TrashResponseFile } from './trash-report.ts'

import { TRASH_MARK } from './trash-mark.ts'
import { DELETED, isUnkeptFailure, MOVED_RESULTS, serverFailure, SIBLING_SKIPPED, STAYED_RESULTS, TRASH_STOPS } from './trash-report.ts'

/** One picture of a delete run: its folder, every file with its ETag, and its size. */
export interface QueuedPicture {
	readonly id: PictureId
	readonly folder: string
	readonly files: readonly TrashRequestFile[]
	readonly bytes: number
	/** The files that stay and whose rows the server checks too: a RAW's JPEG; absent for a rejected picture (DELETE-006.11). */
	readonly keep?: readonly PictureId[]
	/** The RAW and the JPEG subfolder names a RAW's pair lies in; absent for the same folder. */
	readonly subfolders?: readonly [string, string]
	/** The flag a photo chosen with *Delete…* showed; the server keeps it when it is decided anew (ADR 0138). */
	readonly flag?: Flag
}

/** Why a photo stayed: the server's or the start's reason, or why the fresh check left it out. */
export type StayReason = TrashFailure | SkipReason

/** Where a picture is: waiting on the server, or answered. */
export const PICTURE_STATE = { queued: 'queued', moved: 'moved', skipped: 'skipped', unkept: 'unkept', failed: 'failed' } as const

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
	readonly reason: StayReason | null
	readonly unkept: readonly PictureId[]
	/** The result of each file; empty until the server answered. */
	readonly results: readonly TrashResponseFile[]
}

/** The tab's mirror of the server's delete run (ADR 0108): its pictures in order, Stop, and the time its answers took. */
export interface DeleteQueue {
	readonly runId: string
	readonly entries: readonly QueueEntry[]
	readonly stopping: boolean
	readonly answeredMs: number
	readonly answeredPictures: number
}

/** How a failure reason counts in a folder. */
export interface ReasonCount {
	readonly reason: StayReason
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
	/** The moved photos with a file in the trash bin, which *Restore* can bring back. */
	readonly restorable: number
	/** The skipped photos *Stop* held back before they were sent. */
	readonly heldBack: number
	/** The files deleted for good (DELETE-002.21). */
	readonly deletedFiles: number
	readonly files: number
	readonly bytes: number
	readonly folders: readonly FolderProgress[]
}

/** The states a picture is not sent again from, whatever a later delete lists. */
const UNANSWERED: ReadonlySet<PictureState> = new Set([PICTURE_STATE.queued])
/** A file gone before the run reached it: skipped and counted, never re-resolved (DELETE-005.13). */
const GONE = 'notFound'

/** One answer of the server's run: a picture and the result of each of its files. */
export interface RunAnswer {
	readonly id: PictureId
	readonly files: readonly TrashResponseFile[]
}

/** The server's delete run as its endpoints answer it: state, counts, the answers after the cursor and, in full, the pictures and those still queued (DELETE-005.46). */
export interface ServerRun {
	readonly id: string
	readonly state: 'running' | 'stopping' | 'done' | 'stopped' | 'failed'
	readonly total: number
	readonly answered: number
	readonly reason: string | null
	readonly answers: readonly RunAnswer[]
	readonly pictures?: readonly QueuedPicture[]
	readonly queued?: readonly PictureId[]
}

/** The state of a run whose *Stop* waits for the photos under way. */
const RUN_STOPPING = 'stopping'
/** The states of a run the user stopped. */
export const STOPPED_STATES: ReadonlySet<ServerRun['state']> = new Set([RUN_STOPPING, QUEUE_END.stopped])

/** The tab's queue of a run answered in full: every picture, its answer, and those still queued waiting again. */
export function queueOfRun(run: ServerRun): DeleteQueue {
	const empty: DeleteQueue = { runId: run.id, entries: (run.pictures ?? []).map(queued), stopping: STOPPED_STATES.has(run.state), answeredMs: 0, answeredPictures: 0 }
	const waiting = new Set(run.queued ?? [])
	const answered = applyAnswers(empty, run.answers, 0)
	return { ...answered, entries: answered.entries.map((entry) => (waiting.has(entry.picture.id) ? queued(entry.picture) : entry)), answeredPictures: 0 }
}

/** The queue with the server's answers, the latest per picture winning, and the time they took for the time left. */
export function applyAnswers(queue: DeleteQueue, answers: readonly RunAnswer[], elapsedMs: number): DeleteQueue {
	if (answers.length === 0) {
		return queue
	}
	const byId = new Map(answers.map(({ id, files }) => [id, files]))
	return {
		...queue,
		entries: queue.entries.map((entry) => {
			const files = byId.get(entry.picture.id)
			return files === undefined ? entry : answered(entry, files)
		}),
		answeredMs: queue.answeredMs + elapsedMs,
		answeredPictures: queue.answeredPictures + answers.length,
	}
}

/** The queue asked to stop after the chunk on the server. */
export function stopQueue(queue: DeleteQueue): DeleteQueue {
	return { ...queue, stopping: true }
}

/** The queue with every queued picture failed for `reason`, after the server ended the run early. */
export function endRest(queue: DeleteQueue, reason: TrashFailure): DeleteQueue {
	return { ...queue, entries: queue.entries.map((entry) => (entry.state === PICTURE_STATE.queued ? { ...entry, state: PICTURE_STATE.failed, reason } : entry)) }
}

/** A picture the server never got: failed when its start did, skipped when the fresh check left it out or *Stop* held it back (DELETE-005.53, DELETE-002.16, .44), queued while it is checked. */
export function unsentEntry(picture: QueuedPicture, state: 'failed' | 'skipped' | 'queued', reason: StayReason | null): QueueEntry {
	return { ...queued(picture), state, reason }
}

/** The queue with the pictures only this tab knows, but for those the server's run holds a file of. */
export function withUnsent(queue: DeleteQueue, unsent: readonly QueueEntry[]): DeleteQueue {
	const held = new Set(queue.entries.flatMap(({ picture }) => picture.files.map(({ fileId }) => fileId)))
	return { ...queue, entries: [...queue.entries, ...unsent.filter(({ picture }) => !picture.files.some(({ fileId }) => held.has(fileId)))] }
}

/** The files the answers say left their folder, a vanished one with the photo it belonged to (DELETE-002.9). */
export function goneFiles(queue: DeleteQueue): TrashResponseFile[] {
	return queue.entries.flatMap(({ state, results }) => (state === PICTURE_STATE.moved ? results : results.filter(({ result }) => MOVED_RESULTS.has(result))))
}

/** How a run that is no longer running ended: stopped with pictures left, partial or failed with failures, else done. */
export function queueEnd(queue: DeleteQueue): QueueEnd {
	const count = (state: PictureState) => queue.entries.filter((entry) => entry.state === state).length
	if (queue.stopping && count(PICTURE_STATE.queued) > 0) {
		return QUEUE_END.stopped
	}
	if (count(PICTURE_STATE.failed) === 0 && (count(PICTURE_STATE.moved) > 0 || queue.entries.length === 0)) {
		return QUEUE_END.done
	}
	return goneFiles(queue).length > 0 ? QUEUE_END.partial : QUEUE_END.failed
}

/** The moved photos as *Restore* asks for them, without the files deleted for good (DELETE-002.21). */
export function restorable(queue: DeleteQueue): QueuedPicture[] {
	return queue.entries.filter(({ state }) => state === PICTURE_STATE.moved).flatMap(({ picture, results }) => {
		const deleted = new Set(results.filter(({ result }) => result === DELETED).map(({ fileId }) => fileId))
		const files = picture.files.filter(({ fileId }) => !deleted.has(fileId))
		return files.length === 0 ? [] : [{ ...picture, files }]
	})
}

/** The counts of the run and of each folder. */
export function queueProgress(queue: DeleteQueue): QueueProgress {
	const moved = queue.entries.filter(({ state }) => state === PICTURE_STATE.moved)
	const folders = [...new Set(queue.entries.map(({ picture }) => picture.folder))]
	return {
		...counts(queue.entries),
		restorable: restorable(queue).length,
		heldBack: queue.entries.filter(({ state, reason }) => state === PICTURE_STATE.skipped && reason === TRASH_STOPS.stoppedFirst).length,
		deletedFiles: queue.entries.flatMap(({ results }) => results).filter(({ result }) => result === DELETED).length,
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
	return { picture, state: PICTURE_STATE.queued, reason: null, unkept: [], results: [] }
}

/** A picture after its files' results: skipped if one stayed, all vanished or *Stop* came before it (DELETE-005.27), unkept if the trash bin would not keep one, moved if all left, else failed with the first real reason, *Stop* when its other files only wait. */
function answered(before: QueueEntry, files: readonly TrashResponseFile[]): QueueEntry {
	const entry = { ...before, results: files }
	const stayed = files.find(({ result }) => STAYED_RESULTS.has(result))
	if (stayed !== undefined) {
		return { ...entry, state: PICTURE_STATE.skipped, reason: serverFailure(stayed.result) }
	}
	const unkept = files.filter(({ result }) => isUnkeptFailure(result))
	if (unkept.length > 0) {
		return { ...entry, state: PICTURE_STATE.unkept, reason: serverFailure(unkept[0]!.result), unkept: unkept.map(({ fileId }) => fileId) }
	}
	if (files.every(({ result }) => result === SIBLING_SKIPPED)) {
		return { ...entry, state: PICTURE_STATE.skipped, reason: TRASH_STOPS.stoppedFirst }
	}
	const left = files.filter(({ result }) => !MOVED_RESULTS.has(result))
	if (left.length === 0 || (left.length < files.length && left.every(({ result }) => result === GONE))) {
		return { ...entry, state: PICTURE_STATE.moved }
	}
	if (left.every(({ result }) => result === GONE)) {
		return { ...entry, state: PICTURE_STATE.skipped, reason: GONE }
	}
	const cause = left.find(({ result }) => result !== SIBLING_SKIPPED)
	return { ...entry, state: PICTURE_STATE.failed, reason: cause === undefined ? TRASH_STOPS.stoppedFirst : serverFailure(cause.result) }
}

/** The counts of the entries by state; `done` is every answered one. */
function counts(entries: readonly QueueEntry[]) {
	const of = (state: PictureState) => entries.filter((entry) => entry.state === state).length
	return { total: entries.length, done: entries.filter(({ state }) => !UNANSWERED.has(state)).length, moved: of(PICTURE_STATE.moved), skipped: of(PICTURE_STATE.skipped), unkept: of(PICTURE_STATE.unkept), failed: of(PICTURE_STATE.failed) }
}

/** One folder's counts and the reasons its photos failed, in the order first met. */
function folderProgress(folder: string, entries: readonly QueueEntry[]): FolderProgress {
	const reasons = new Map<StayReason, number>()
	entries.filter(({ state }) => state === PICTURE_STATE.failed).forEach(({ reason }) => reasons.set(reason!, (reasons.get(reason!) ?? 0) + 1))
	const { total, done, moved, failed } = counts(entries)
	return { folder, total, done, moved, failed, reasons: [...reasons].map(([reason, count]) => ({ reason, count })) }
}

/** One picture to restore: its file ids, a RAW's files with the JPEG that stayed, whose flag it takes back, or a chosen photo's with the flag it had (DELETE-006.13, ADR 0138). */
export type RestoreRequest = readonly number[] | { readonly files: readonly number[], readonly keep: readonly number[] } | { readonly files: readonly number[], readonly flag: Flag }

/** The picture as restore takes it: a RAW names the JPEG it kept, a chosen photo its flag (DELETE-006.13). */
export function restorePicture(files: readonly number[], { keep, flag }: Pick<QueuedPicture, 'keep' | 'flag'>): RestoreRequest {
	if (flag !== undefined) {
		return { files, flag }
	}
	return keep === undefined ? files : { files, keep }
}

/** The reason every photo of the queue failed for, null when they moved, still wait or differ. */
export function soleCause(queue: DeleteQueue | null): StayReason | null {
	const reasons = new Set((queue?.entries ?? []).map(({ state, reason }) => (state === PICTURE_STATE.failed ? reason : null)))
	return reasons.size === 1 ? [...reasons][0]! : null
}

/** Each file's mark in the grid: the first queued photo is on its way, one whose files failed stays marked until the run is closed (DELETE-002.42). */
export function runMarks(queue: DeleteQueue | null, ended: boolean): Map<PictureId, TrashMark> {
	const waiting = ended ? [] : (queue?.entries ?? []).filter(({ state }) => state === PICTURE_STATE.queued)
	const failed = (queue?.entries ?? []).filter(({ state }) => state === PICTURE_STATE.failed)
	const marked = [...failed.map((entry) => [entry, TRASH_MARK.failed] as const), ...waiting.map((entry, index) => [entry, index === 0 ? TRASH_MARK.moving : TRASH_MARK.queued] as const)]
	return new Map(marked.flatMap(([{ picture }, mark]) => picture.files.map(({ fileId }) => [fileId, mark] as const)))
}
