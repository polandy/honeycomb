// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { DeleteQueue, QueuedPicture, QueueEnd, ServerRun } from '../logic/delete-queue.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { TrashMark } from '../logic/trash-mark.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { DeleteJobHooks } from './delete-job-hooks.ts'
import type { Outcome } from './delete-job-view.ts'
import type { PlannedDelete } from './delete-start.ts'

import { computed, ref, shallowRef } from 'vue'
import { applyAnswers, endRest, goneFiles, QUEUE_END, queueEnd, queueOfRun, runMarks, stopQueue } from '../logic/delete-queue.ts'
import { TRASH_STOPS } from '../logic/trash-report.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { useUnkeptAsk } from './delete-ask.ts'
import { jobStatus } from './delete-job-phase.ts'
import { endAnnouncement, progressAnnouncement, restoredAnnouncement, startAnnouncement, unreachableNote } from './delete-job-text.ts'
import { useDeleteJobView } from './delete-job-view.ts'
import { useDeleteRestore } from './delete-restore.ts'
import { isLocal, useDeleteStart } from './delete-start.ts'
import { useStall } from './stall-flow.ts'

const NO_MARKS: ReadonlyMap<PictureId, TrashMark> = new Map()
const QUARTERS = 4
/** The seconds before asking again when a step moved nothing (another worker holds the run) or the server could not be reached. */
const POLL_SECONDS = 2
const RETRY_SECONDS = 10
const PROTECTED = 'protected'
const SERVER_ENDS: ReadonlySet<string> = new Set(['done', 'stopped', 'failed'])

export type { DeleteJobHooks } from './delete-job-hooks.ts'
export type { DeleteJobAction } from './delete-job-phase.ts'
export type { DeletePanel, FolderRow, UnkeptName } from './delete-job-panel.ts'

/** The app's delete-rejected run on the server, mirrored in the tab: its strip, panel, marks and job row (ADR 0108, DELETE-005.23 to .29, .44 to .49). */
export function useDeleteJob(hooks: DeleteJobHooks) {
	let driving: Promise<void> | null = null
	let cursor = 0
	let names = new Map<number, string>()
	let quarter = 0
	/** The files told as gone, so an answer read twice tells nothing twice. */
	let gone = new Set<PictureId>()
	/** The server's run that ended while another delete was still checked; its end shows once that is settled. */
	let waitingEnd: ServerRun | null = null
	/** How often a run was shown in full; an answer asked for before the last time is stale. */
	let shows = 0
	const { stalled, arm: armStall } = useStall(hooks.schedule)
	const queue = shallowRef<DeleteQueue | null>(null)
	const outcome = shallowRef<Outcome | null>(null)
	const nameOf = (fileId: PictureId) => names.get(fileId) ?? String(fileId)
	const unkept = useUnkeptAsk(nameOf)
	const { restoring, restored, problems: notRestored, restore: restoreMoved, leave: leaveRestore } = useDeleteRestore(hooks.restore, nameOf)
	const problems = shallowRef<string[]>([])
	const hidden = ref(false)
	const expanded = ref(false)

	const { progress, phase, facts, lines, tone, actions, restoreLabel, panel } = useDeleteJobView({ queue, outcome, asking: unkept.asking, restoring, restored, stalled, problems: () => [...notRestored.value, ...problems.value], fileName: (fileId) => names.get(fileId) ?? null })

	/** Keeps the queue's next state, tells which files went, announces each quarter and asks about files the trash bin would not keep. */
	function changed(next: DeleteQueue) {
		queue.value = next
		const fresh = goneFiles(next).filter(({ fileId }) => !gone.has(fileId))
		if (fresh.length > 0) {
			fresh.forEach(({ fileId }) => gone.add(fileId))
			hooks.answered(fresh)
		}
		const { done, total } = progress.value
		const reached = total === 0 ? 0 : Math.floor(done * QUARTERS / total)
		if (reached > quarter && reached < QUARTERS) {
			hooks.announce(progressAnnouncement(done, total))
		}
		quarter = Math.max(quarter, reached)
		if (unkept.ask(next)) {
			hidden.value = false
		}
	}

	/** The queue with the server's answers since the cursor, and Stop as the server knows it. */
	function take(run: ServerRun, elapsedMs: number) {
		const answered = applyAnswers(queue.value!, run.answers, elapsedMs)
		if (run.answers.length > 0) {
			armStall(!SERVER_ENDS.has(run.state))
		}
		cursor = run.answered
		changed(run.state === 'stopping' || run.state === 'stopped' ? stopQueue(answered) : answered)
	}

	/** Shows an end; one with a problem brings a hidden strip back. */
	function conclude(end: QueueEnd, protectedEnd: boolean, live: boolean) {
		armStall(false)
		outcome.value = { end, protectedEnd }
		if (end === QUEUE_END.partial || end === QUEUE_END.failed) {
			hidden.value = false
		}
		if (live) {
			hooks.announce(endAnnouncement(end, progress.value, facts.value))
			hooks.ended()
		}
	}

	const starts = useDeleteStart({
		run: hooks.run,
		queue,
		ended: () => outcome.value !== null,
		protectedError: hooks.protectedError,
		fresh: () => {
			hidden.value = false
			expanded.value = false
			outcome.value = null
		},
		named: (more) => {
			names = new Map([...names, ...more])
		},
		changed,
		show,
		started: () => hooks.announce(startAnnouncement(progress.value.total - progress.value.done)),
		conclude,
		joins: () => {
			const goesOn = waitingEnd === null ? outcome.value === null && queue.value?.stopping === false : waitingEnd.state === QUEUE_END.done
			return goesOn && !isLocal(queue.value) ? queue.value!.runId : null
		},
		settled: (protectedEnd) => {
			if (waitingEnd !== null) {
				endedBy(waitingEnd, true, protectedEnd || waitingEnd.reason === PROTECTED)
			}
		},
		forget,
		requestStop,
	})
	const marks = computed(() => (isLocal(queue.value) && outcome.value === null ? NO_MARKS : runMarks(queue.value === null ? null : starts.withoutChecked(queue.value), outcome.value !== null)))

	/** Shows the run in full, as the server holds it, with the photos only this tab knows; another run starts its counts afresh. */
	function show(run: ServerRun) {
		if (run.id !== queue.value?.runId) {
			gone = new Set()
			unkept.reset()
		}
		shows += 1
		cursor = run.answered
		waitingEnd = null
		outcome.value = null
		quarter = 0
		changed(starts.withOwn(queueOfRun(run)))
	}

	/** Whether the server's run ended, and shows how; only an end seen live is announced and refreshes the folders. */
	function endedBy(run: ServerRun, live: boolean, protectedEnd = run.reason === PROTECTED): boolean {
		if (!SERVER_ENDS.has(run.state)) {
			return false
		}
		if (starts.checking()) {
			waitingEnd = run
			armStall(false)
			return true
		}
		waitingEnd = null
		const ended = run.state === 'failed' ? endRest(queue.value!, TRASH_STOPS.notSent) : queue.value!
		changed(ended)
		conclude(run.state === 'failed' ? QUEUE_END.failed : queueEnd(ended), protectedEnd, live)
		return true
	}

	/** Reads the run in full and shows it; one the server no longer knows leaves the strip. */
	async function reread(): Promise<void> {
		const run = await hooks.run.status(0, true)
		if (run === null) {
			forget()
		} else {
			show(run)
		}
	}

	/** Steps the server's run while the tab is open, until it ends; another worker's run is followed by polling (DELETE-005.45). */
	function drive(): Promise<void> {
		driving ??= (async () => {
			try {
				armStall(true)
				for (;;) {
					const startedAt = hooks.now()
					const asked = queue.value?.runId
					const before = shows
					let run: ServerRun | null
					try {
						run = await hooks.run.step(cursor)
						if (shows !== before) {
							// A delete joined meanwhile, so this answer may tell an end that no longer holds.
							continue
						}
						if (run !== null && run.id === queue.value?.runId && run.total > starts.held(queue.value).length) {
							// Another tab or device added photos to the run.
							await reread()
							continue
						}
					} catch (error) {
						logger.warn('Could not reach the delete run on the server', { error })
						problems.value = [unreachableNote()]
						await hooks.wait(RETRY_SECONDS)
						continue
					}
					problems.value = []
					if (queue.value !== null && queue.value.runId !== asked) {
						// A start replaced the run while this step was on its way; the answer is of the old one.
						continue
					}
					if (run === null || run.id !== queue.value?.runId) {
						forget()
						return
					}
					take(run, hooks.now() - startedAt)
					if (endedBy(run, true)) {
						return
					}
					if (run.answers.length === 0) {
						await hooks.wait(POLL_SECONDS)
					}
				}
			} finally {
				driving = null
			}
		})()
		return driving
	}

	/** Starts the confirmed pictures as they are, once the waiting decisions are saved (DELETE-005.23, DELETE-002.10). */
	const start = (pictures: readonly QueuedPicture[], pictureNames: ReadonlyMap<PictureId, string>) => startPlanned(pictures, async () => {
		await hooks.flush()
		return { pictures, names: pictureNames, skipped: [] }
	})

	/** Shows the run at once, then checks the photos by `plan` and has the server move them (DELETE-002.13, DELETE-005.27, .44). */
	async function startPlanned(shown: readonly QueuedPicture[], plan: () => Promise<PlannedDelete>): Promise<void> {
		leaveRestore()
		problems.value = []
		await starts.start(shown, plan)
		await goOn()
	}

	/** Steps the server's run unless it ended or is stepped already. */
	async function goOn(): Promise<void> {
		if (driving === null && queue.value !== null && outcome.value === null && waitingEnd === null && !isLocal(queue.value)) {
			await drive()
		}
	}

	/** Takes up the user's run when the app opens, from this or another device: a running one goes on, an ended one shows its end (DELETE-005.46). */
	async function adopt(): Promise<void> {
		const run = await hooks.run.status(0, true)
		if (run === null || queue.value !== null) {
			return
		}
		show(run)
		if (!endedBy(run, false)) {
			await drive()
		}
	}

	/** *Try again*: the server sends the failed photos again with the files of the start, and those it never got join the same run (DELETE-005.29). */
	async function retry(): Promise<void> {
		const runId = queue.value?.runId
		if (driving !== null || starts.starting.value || runId === undefined) {
			return
		}
		problems.value = []
		if (isLocal(queue.value)) {
			await starts.resend(null)
			await goOn()
			return
		}
		const run = await hooks.run.retry(cursor)
		if (run === null) {
			if (!await starts.resend(null)) {
				forget()
			}
			await goOn()
			return
		}
		if (run.id === runId && run.state !== QUEUE_END.stopped) {
			await reread()
			await starts.resend(runId)
		} else if (!await starts.resend(null)) {
			// Another device replaced the run, or it stopped and takes no more; what never started went as a start of its own, or there was nothing.
			await reread()
		}
		await goOn()
	}

	/** *Stop*: the server ends the run after the chunk in flight; a delete still being checked is not sent (DELETE-005.12, DELETE-002.44). */
	async function stop(): Promise<void> {
		if (queue.value === null || outcome.value !== null) {
			return
		}
		starts.stop()
		changed(stopQueue(queue.value))
		if (!isLocal(queue.value) && waitingEnd === null) {
			await requestStop()
		}
	}

	/** Asks the server to stop the run and shows its end when no step will. */
	async function requestStop(): Promise<void> {
		changed(stopQueue(queue.value!))
		const run = await hooks.run.stop(cursor)
		if (run !== null && driving === null && run.id === queue.value?.runId) {
			take(run, 0)
			endedBy(run, true)
		}
	}

	/** *Restore N*: brings back every photo the run moved (DELETE-005.19). */
	async function restore(): Promise<void> {
		if (queue.value === null) {
			return
		}
		problems.value = []
		const { mixed } = facts.value
		const { fileIds, folders, count } = await restoreMoved(queue.value)
		if (fileIds.size > 0) {
			hooks.restored(fileIds, folders)
		}
		if (count !== null) {
			hooks.announce(restoredAnnouncement(count, mixed))
			hooks.ended()
		}
	}

	/** Leaves the strip without asking the server. */
	function forget(): void {
		queue.value = null
		outcome.value = null
		leaveRestore()
		unkept.reset()
		problems.value = []
		expanded.value = false
		armStall(false)
		starts.reset()
		waitingEnd = null
		gone = new Set()
		quarter = 0
		cursor = 0
	}

	/** *Close* of an ended run: the server forgets it, so it leaves the strip and Background jobs on every device (DELETE-005.15). */
	function close(): void {
		if (driving !== null || starts.starting.value || outcome.value === null) {
			return
		}
		if (!isLocal(queue.value)) {
			fireAndLog(hooks.run.dismiss(), 'Could not dismiss the delete run')
		}
		forget()
	}

	/** Answers the warning before deleting for good; only a confirm, and only while an admin allows it, queues the files on the server again (ADR 0036, DELETE-002.39). */
	function answerPermanent(yes: boolean): void {
		const ids = unkept.answered()
		if (yes && hooks.permanentDelete() && ids.length > 0) {
			fireAndLog(permanently(ids), 'Could not delete the files for good')
		} else if (queue.value !== null) {
			unkept.ask(queue.value)
		}
	}

	/** Has the server delete the confirmed files for good, and goes on with the run. */
	async function permanently(ids: readonly PictureId[]): Promise<void> {
		if (await hooks.run.permanent(ids, cursor) === null) {
			forget()
			return
		}
		if (driving === null) {
			await reread()
			await goOn()
		}
	}

	/** The mark of a picture of the files in the grid, null outside the run (DELETE-005.26, DELETE-002.42). */
	function markOf(fileIds: readonly PictureId[]): TrashMark | null {
		return fileIds.map((fileId) => marks.value.get(fileId)).find((mark) => mark !== undefined) ?? null
	}

	/** The job's row under Background jobs. */
	function row(): JobRow | null {
		const now = phase.value
		if (now === null) {
			return null
		}
		const [title, detail] = lines.value
		return { title, detail, status: jobStatus(now), done: progress.value.done, total: progress.value.total, pausable: false }
	}

	const job: Job = {
		kind: 'trash',
		row,
		stop: () => fireAndLog(stop(), 'Could not stop the delete run'),
		open: () => {
			hidden.value = false
			expanded.value = true
		},
		dismiss: close,
	}

	return {
		phase,
		lines,
		tone,
		actions,
		restoreLabel,
		panel,
		asking: unkept.asking,
		/** Whether the warning may offer to delete for good (DELETE-002.39). */
		permanentDelete: hooks.permanentDelete,
		starting: starts.starting,
		hidden,
		expanded,
		progress,
		job,
		start,
		startPlanned,
		adopt,
		stop: job.stop,
		open: job.open!,
		hide: () => {
			hidden.value = true
			expanded.value = false
		},
		collapse: () => {
			expanded.value = false
		},
		retry,
		restore,
		close,
		answerPermanent,
		markOf,
	}
}

/** The background job of the app's delete runs. */
export type DeleteJob = ReturnType<typeof useDeleteJob>
