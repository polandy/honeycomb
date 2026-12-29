// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ShallowRef } from 'vue'
import type { RejectsRunApi } from '../api/rejects-run.ts'
import type { DeleteQueue, QueuedPicture, QueueEnd, QueueEntry, ServerRun } from '../logic/delete-queue.ts'
import type { SkipReason } from '../logic/fresh-check.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { PartedStart } from './start-in-parts.ts'

import { computed, ref } from 'vue'
import { PICTURE_STATE, QUEUE_END, queueEnd, queueOfRun, unsentEntry, withUnsent } from '../logic/delete-queue.ts'
import { logger } from '../shared/logger.ts'
import { startFailure } from './start-failure.ts'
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
	readonly run: Pick<RejectsRunApi, 'start' | 'add' | 'status'>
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

/** Checks confirmed deletes and hands them to the server's run one after the other, keeping the photos that never reached it (DELETE-002.13, DELETE-005.27, .53). */
export function useDeleteStart(job: DeleteStartJob) {
	/** The photos of this tab the server's run does not hold: left out by the check, or their start failed. */
	let unsent: QueueEntry[] = []
	/** The starts so far; one waits for the one before, so two confirms never race for the run. */
	let posting: Promise<void> = Promise.resolve()
	let stopAsked = false
	const pending = ref(0)

	/** Runs one start after those before it, counted as pending until it ended. */
	async function inTurn(start: () => Promise<void>): Promise<void> {
		pending.value += 1
		const posted = posting.then(start)
		posting = posted.catch(() => undefined)
		try {
			await posted
		} finally {
			pending.value -= 1
		}
	}

	/** Shows the run in the frame of the press, then checks the photos by `plan` and starts them, or adds them to the run that is on. */
	async function start(shown: readonly QueuedPicture[], plan: () => Promise<PlannedDelete>): Promise<void> {
		if (pending.value === 0) {
			stopAsked = false
		}
		if (job.queue.value === null || job.ended()) {
			job.fresh()
			unsent = []
			job.queue.value = queueOfRun(localRun(shown))
		}
		await inTurn(() => post(plan, shown, null))
	}

	/** The first request of a start: a run of its own, or a join to the run `joining`, which it opens again. */
	function firstPart(joining: string | null) {
		return joining === null
			? job.run.start
			: async (part: readonly QueuedPicture[]) => {
				await job.run.add(part, joining)
				return job.run.status(0, true)
			}
	}

	/** Checks and sends one confirmed delete. */
	async function post(plan: () => Promise<PlannedDelete>, shown: readonly QueuedPicture[], joining: string | null): Promise<void> {
		let planned: PlannedDelete
		try {
			planned = await plan()
		} catch (error) {
			notStarted(shown, error)
			return
		}
		job.named(planned.names)
		if (stopAsked) {
			if (isLocal(job.queue.value)) {
				job.conclude(QUEUE_END.stopped, false, true)
			}
			return
		}
		unsent.push(...planned.skipped.map(({ picture, reason }) => unsentEntry(picture, PICTURE_STATE.skipped, reason)))
		if (planned.pictures.length === 0) {
			showUnsent(false)
			return
		}
		let started: PartedStart<ServerRun, QueuedPicture>
		try {
			const lost = (error: unknown) => logger.warn('The start of the delete run got no answer; sending it again', { error })
			started = await startInParts(planned.pictures, { first: firstPart(joining), later: (part, run) => job.run.add(part, run.id), reread: () => job.run.status(0, true), lost })
		} catch (error) {
			notStarted(planned.pictures, error)
			return
		}
		if (started.job === null) {
			job.forget()
			return
		}
		unsent.push(...started.unsent.map((picture) => unsentEntry(picture, PICTURE_STATE.failed, startFailure(started.error))))
		job.show(started.job)
		job.started()
		if (stopAsked) {
			await job.requestStop()
		}
	}

	/** Keeps the photos of a start that failed, each with the reason; nothing of them moved. */
	function notStarted(pictures: readonly QueuedPicture[], error: unknown) {
		logger.error('Could not start the delete run', { error })
		unsent.push(...pictures.map((picture) => unsentEntry(picture, PICTURE_STATE.failed, startFailure(error))))
		showUnsent(job.protectedError(error))
	}

	/** Shows the photos only this tab knows: beside the server's run, or as an ended run of their own. */
	function showUnsent(protectedEnd: boolean) {
		const queue = job.queue.value
		const alone = queue === null || isLocal(queue)
		const next = withUnsent(alone ? queueOfRun(localRun([])) : { ...queue, entries: held(queue) }, unsent)
		job.changed(next)
		if (alone || job.ended()) {
			job.conclude(queueEnd(next), protectedEnd, true)
		}
	}

	/** The entries the server's run holds. */
	function held(queue: DeleteQueue): QueueEntry[] {
		return queue.entries.filter((entry) => !unsent.includes(entry))
	}

	/** Sends the photos whose start failed again, into the run `runId` or, when none started, as a run of their own; false when there are none. */
	async function resend(runId: string | null, names: ReadonlyMap<PictureId, string>): Promise<boolean> {
		const pictures = unsent.filter(({ state }) => state === PICTURE_STATE.failed).map(({ picture }) => picture)
		if (pictures.length === 0) {
			return false
		}
		unsent = unsent.filter(({ state }) => state !== PICTURE_STATE.failed)
		stopAsked = false
		if (runId === null) {
			job.fresh()
			job.queue.value = queueOfRun(localRun(pictures))
		}
		await inTurn(() => post(async () => ({ pictures, names, skipped: [] }), pictures, runId))
		return true
	}

	return {
		/** Whether a confirmed delete is not yet on the server, so closing the page would lose it (DELETE-002.34). */
		starting: computed(() => pending.value > 0),
		start,
		resend,
		held,
		/** The server's run with the photos only this tab knows. */
		withOwn: (queue: DeleteQueue) => withUnsent(queue, unsent),
		/** Holds back what is still being checked. */
		stop: () => {
			stopAsked = pending.value > 0
		},
		reset: () => {
			unsent = []
		},
	}
}
