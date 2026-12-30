// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ShallowRef } from 'vue'
import type { RejectsRunApi } from '../api/rejects-run.ts'
import type { DeleteQueue, QueuedPicture, QueueEnd, QueueEntry, ServerRun, StayReason } from '../logic/delete-queue.ts'
import type { SkipReason } from '../logic/fresh-check.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { PartedStart } from './start-in-parts.ts'

import { computed, ref } from 'vue'
import { errorCodeOf, JOB_NOT_FOUND } from '../api/core.ts'
import { PICTURE_STATE, QUEUE_END, queueEnd, queueOfRun, unsentEntry, withUnsent } from '../logic/delete-queue.ts'
import { isUnanswered } from '../logic/flag-settle.ts'
import { TRASH_STOPS } from '../logic/trash-report.ts'
import { logger } from '../shared/logger.ts'
import { startFailure, StartUnknownError } from './start-failure.ts'
import { startInParts } from './start-in-parts.ts'

/** The run id of the pictures shown before the server answered the start, or after it refused it. */
const LOCAL_RUN = 'local'

/** What a confirmed delete sends once its photos are checked: the pictures, their files' names and the photos the check left out. */
export interface PlannedDelete {
	readonly pictures: readonly QueuedPicture[]
	readonly names: ReadonlyMap<PictureId, string>
	readonly skipped: readonly { readonly picture: QueuedPicture, readonly reason: SkipReason }[]
}

/** The delete job's state and steps a start works on. */
export interface DeleteStartJob {
	readonly run: Pick<RejectsRunApi, 'start' | 'add' | 'status' | 'stop'>
	readonly queue: ShallowRef<DeleteQueue | null>
	readonly ended: () => boolean
	readonly protectedError: (error: unknown) => boolean
	/** Clears what the strip shows of an ended run, for a new one. */
	readonly fresh: () => void
	readonly named: (names: ReadonlyMap<PictureId, string>) => void
	readonly changed: (next: DeleteQueue) => void
	readonly show: (run: ServerRun) => void
	readonly started: () => void
	readonly conclude: (end: QueueEnd, protectedEnd: boolean, live: boolean) => void
	/** No delete is checked any more: an end of the server's run that waited for that shows now. */
	readonly settled: (protectedEnd: boolean) => void
	/** The server's run on show, which takes a further delete also when it finished meanwhile; null without one, or when it stops or failed (DELETE-005.27). */
	readonly joins: () => string | null
	readonly forget: () => void
	readonly requestStop: () => Promise<void>
}

const RUNNING: ServerRun['state'] = 'running'

/** The confirmed pictures as a run of the tab alone, all queued. */
function localRun(pictures: readonly QueuedPicture[]): ServerRun {
	return { id: LOCAL_RUN, state: RUNNING, total: pictures.length, answered: 0, reason: null, answers: [], pictures, queued: pictures.map(({ id }) => id) }
}

/** Whether the queue is of this tab alone: no run on the server stands behind it. */
export function isLocal(queue: DeleteQueue | null): boolean {
	return queue?.runId === LOCAL_RUN
}

/** The check of a confirmed delete, run when its turn comes and again on *Try again*. */
type Plan = () => Promise<PlannedDelete>

/** `plan` for `pictures` alone, so a retry sends nothing beyond what failed. */
function planOnly(plan: Plan, pictures: readonly QueuedPicture[]): Plan {
	const wanted = new Set(pictures.flatMap(({ files }) => files.map(({ fileId }) => fileId)))
	const isWanted = ({ files }: QueuedPicture) => files.some(({ fileId }) => wanted.has(fileId))
	return async () => {
		const planned = await plan()
		return { ...planned, pictures: planned.pictures.filter(isWanted), skipped: planned.skipped.filter(({ picture }) => isWanted(picture)) }
	}
}

/** Whether the server's run holds a file of one of the pictures. */
function holds(run: ServerRun, pictures: readonly QueuedPicture[]): boolean {
	const files = new Set((run.pictures ?? []).flatMap((picture) => picture.files.map(({ fileId }) => fileId)))
	return pictures.some((picture) => picture.files.some(({ fileId }) => files.has(fileId)))
}

/** A confirmed delete whose turn came: its check, the photos the user saw, the run it joins again, and its entries shown while it is checked. */
interface ConfirmedDelete {
	readonly plan: Plan
	readonly shown: readonly QueuedPicture[]
	readonly joining: string | null
	readonly waiting: readonly QueueEntry[]
}

/** Checks confirmed deletes and hands them to the server's run one after the other, keeping the photos that never reached it (DELETE-002.13, DELETE-005.27, .53). */
export function useDeleteStart(job: DeleteStartJob) {
	/** The photos of this tab the server's run does not hold: still checked, left out by the check, held back by *Stop*, or their start failed. */
	let unsent: QueueEntry[] = []
	/** The pictures of every entry this tab made, copies of its own, so none is taken for one of the server's run. */
	const own = new WeakSet<QueuedPicture>()
	/** The check of each photo whose start failed. */
	let plans = new Map<QueueEntry, Plan>()
	/** The starts so far; one waits for the one before, so two confirms never race for the run. */
	let posting: Promise<void> = Promise.resolve()
	/** How often *Stop* was pressed; it holds back the deletes confirmed before it, not those after. */
	let stops = 0
	/** The ended run this tab showed last, which a lost start is never taken for. */
	let endedRun: string | null = null
	const pending = ref(0)

	/** An entry only this tab knows. */
	function ownEntry(picture: QueuedPicture, state: 'failed' | 'skipped' | 'queued', reason: StayReason | null): QueueEntry {
		const copy = { ...picture }
		own.add(copy)
		return unsentEntry(copy, state, reason)
	}

	/** Runs one start after those before it, counted as pending until it ended; `isStopped` tells whether *Stop* came since. */
	async function inTurn(start: (isStopped: () => boolean) => Promise<void>): Promise<void> {
		const before = stops
		pending.value += 1
		const posted = posting.then(() => start(() => stops !== before))
		posting = posted.catch(() => undefined)
		try {
			await posted
		} finally {
			pending.value -= 1
		}
	}

	/** Shows `pictures` as a run of this tab until the server answers. */
	function showLocal(pictures: readonly QueuedPicture[]) {
		if (job.queue.value !== null && !isLocal(job.queue.value)) {
			endedRun = job.queue.value.runId
		}
		job.fresh()
		job.queue.value = queueOfRun(localRun(pictures))
	}

	/** Shows the run in the frame of the press, then checks the photos by `plan` and starts them, or adds them to the run that is on. */
	async function start(shown: readonly QueuedPicture[], plan: Plan): Promise<void> {
		const queue = job.queue.value
		const waiting = shown.map((picture) => ownEntry(picture, PICTURE_STATE.queued, null))
		if (queue === null || job.ended()) {
			forgetUnsent()
			showLocal(shown)
		} else {
			job.changed(withUnsent(queue, waiting))
		}
		unsent.push(...waiting)
		await inTurn((isStopped) => post({ plan, shown, joining: null, waiting }, isStopped))
	}

	/** The first request of a start: a run of its own, or a join to the run `joining`, which it opens again while the server has it. */
	function firstPart(joining: string | null) {
		return joining === null
			? job.run.start
			: async (part: readonly QueuedPicture[]) => {
				try {
					await job.run.add(part, joining)
				} catch (error) {
					if (errorCodeOf(error) !== JOB_NOT_FOUND) {
						throw error
					}
					// Another device closed or replaced that run.
					return job.run.start(part)
				}
				return job.run.status(0, true)
			}
	}

	/** Sends the pictures; a start whose answers were all lost is looked up, since the server may have it (DELETE-002.29). */
	async function send(pictures: readonly QueuedPicture[], joining: string | null, isStopped: () => boolean): Promise<PartedStart<ServerRun, QueuedPicture>> {
		const lost = (error: unknown) => logger.warn('The start of the delete run got no answer; sending it again', { error })
		try {
			return await startInParts(pictures, { first: firstPart(joining), later: (part, run) => job.run.add(part, run.id), reread: () => job.run.status(0, true), lost, stopped: isStopped })
		} catch (error) {
			if (!isUnanswered(error)) {
				throw error
			}
			let run: ServerRun | null
			try {
				run = await job.run.status(0, true)
			} catch (unread) {
				logger.warn('Could not ask whether the delete run started', { error: unread })
				throw new StartUnknownError()
			}
			if (run === null || run.id === endedRun || !holds(run, pictures)) {
				throw error
			}
			return { job: run, unsent: pictures.filter((picture) => !holds(run, [picture])), error }
		}
	}

	/** Checks and sends one confirmed delete. */
	async function post({ plan, shown, joining, waiting }: ConfirmedDelete, isStopped: () => boolean): Promise<void> {
		const settle = () => {
			unsent = unsent.filter((entry) => !waiting.includes(entry))
		}
		let planned: PlannedDelete
		try {
			planned = await plan()
		} catch (error) {
			settle()
			notStarted(shown, plan, error)
			return
		}
		job.named(planned.names)
		if (isStopped()) {
			settle()
			holdBack(shown)
			showUnsent(false, QUEUE_END.stopped)
			return
		}
		unsent.push(...planned.skipped.map(({ picture, reason }) => ownEntry(picture, PICTURE_STATE.skipped, reason)))
		if (planned.pictures.length === 0) {
			settle()
			showUnsent(false)
			return
		}
		let started: PartedStart<ServerRun, QueuedPicture>
		try {
			started = await send(planned.pictures, joining ?? job.joins(), isStopped)
		} catch (error) {
			settle()
			notStarted(planned.pictures, plan, error)
			if (isStopped() && error instanceof StartUnknownError) {
				await stopUnseen()
			}
			return
		}
		settle()
		if (started.job === null) {
			job.forget()
			return
		}
		if (started.error === null) {
			holdBack(started.unsent)
		} else {
			keepFailed(started.unsent, plan, started.error)
		}
		job.show(started.job)
		job.started()
		if (isStopped()) {
			await job.requestStop()
		}
	}

	/** Keeps the photos *Stop* held back before they were sent, as not moved. */
	function holdBack(pictures: readonly QueuedPicture[]) {
		unsent.push(...pictures.map((picture) => ownEntry(picture, PICTURE_STATE.skipped, TRASH_STOPS.stoppedFirst)))
	}

	/** Stops the run a start may have made on the server without the tab hearing of it. */
	async function stopUnseen() {
		try {
			await job.run.stop(0)
		} catch (error) {
			logger.warn('Could not stop a delete run that may have started', { error })
		}
	}

	/** Keeps photos whose start failed, each with the reason and its check for *Try again*. */
	function keepFailed(pictures: readonly QueuedPicture[], plan: Plan, error: unknown) {
		const failed = pictures.map((picture) => ownEntry(picture, PICTURE_STATE.failed, startFailure(error)))
		failed.forEach((entry) => plans.set(entry, plan))
		unsent.push(...failed)
	}

	/** Keeps the photos of a start that failed as a whole; nothing of them moved. */
	function notStarted(pictures: readonly QueuedPicture[], plan: Plan, error: unknown) {
		logger.error('Could not start the delete run', { error })
		keepFailed(pictures, plan, error)
		showUnsent(job.protectedError(error))
	}

	/** Shows the photos only this tab knows: beside the server's run, or as an ended run of their own once none is checked any more; failed ones win over `end`, so *Try again* stays. */
	function showUnsent(protectedEnd: boolean, end?: QueueEnd) {
		const queue = job.queue.value
		const alone = queue === null || isLocal(queue)
		const hasFailed = unsent.some(({ state }) => state === PICTURE_STATE.failed)
		const next = withUnsent(alone ? queueOfRun(localRun([])) : { ...queue, entries: held(queue) }, unsent)
		job.changed(next)
		if (checking()) {
			return
		}
		if (alone || job.ended()) {
			job.conclude(hasFailed ? queueEnd(next) : end ?? queueEnd(next), protectedEnd, true)
		} else {
			job.settled(protectedEnd)
		}
	}

	/** Whether a confirmed delete is still checked or on its way, so nothing shows as ended and *Stop* reaches it (DELETE-002.44). */
	function checking(): boolean {
		return unsent.some(({ state }) => state === PICTURE_STATE.queued)
	}

	/** The queue without the photos still checked: marked, their waiting sidecars would not be written. */
	function withoutChecked(queue: DeleteQueue): DeleteQueue {
		return { ...queue, entries: queue.entries.filter(({ picture, state }) => state !== PICTURE_STATE.queued || !own.has(picture)) }
	}

	/** The entries the server's run holds. */
	function held(queue: DeleteQueue): QueueEntry[] {
		return queue.entries.filter(({ picture }) => !own.has(picture))
	}

	/** Checks the photos whose start failed again and sends them, into the run `runId` or, when none started, as a run of their own; false when there are none. */
	async function resend(runId: string | null): Promise<boolean> {
		const failed = unsent.filter(({ state }) => state === PICTURE_STATE.failed)
		if (failed.length === 0) {
			return false
		}
		const byPlan = new Map<Plan, QueuedPicture[]>()
		failed.forEach((entry) => {
			const plan = plans.get(entry)!
			byPlan.set(plan, [...(byPlan.get(plan) ?? []), entry.picture])
		})
		unsent = unsent.filter(({ state }) => state !== PICTURE_STATE.failed)
		plans = new Map()
		if (runId === null) {
			showLocal(failed.map(({ picture }) => picture))
		}
		await Promise.all([...byPlan].map(([plan, pictures]) => inTurn((isStopped) => post({ plan: planOnly(plan, pictures), shown: pictures, joining: runId, waiting: [] }, isStopped))))
		return true
	}

	/** Forgets the photos of the run before. */
	function forgetUnsent() {
		unsent = []
		plans = new Map()
	}

	return {
		/** Whether a confirmed delete is not yet on the server, so closing the page would lose it (DELETE-002.34). */
		starting: computed(() => pending.value > 0),
		start,
		resend,
		held,
		withoutChecked,
		checking,
		/** The server's run with the photos only this tab knows. */
		withOwn: (queue: DeleteQueue) => withUnsent(queue, unsent),
		/** Holds back what is still being checked. */
		stop: () => {
			stops += 1
		},
		reset: forgetUnsent,
	}
}
