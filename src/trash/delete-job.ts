// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RejectsRunApi } from '../api/rejects-run.ts'
import type { RestoreResponseFile } from '../api/rejects.ts'
import type { DeleteQueue, QueuedPicture, QueueEnd, QueueProgress, RestoreRequest, ServerRun } from '../logic/delete-queue.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { TrashFailure } from '../logic/trash-report.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { UnkeptName } from './delete-job-panel.ts'
import type { DeleteJobAction } from './delete-job-phase.ts'
import type { DeletePhase, StripFacts } from './delete-job-text.ts'
import type { PartedStart } from './start-in-parts.ts'

import { computed, ref, shallowRef } from 'vue'
import { applyAnswers, endRest, PICTURE_STATE, QUEUE_END, queueEnd, queueOfRun, queueProgress, remainingMs, restorePicture, stopQueue, withUnsent } from '../logic/delete-queue.ts'
import { restoredCount } from '../logic/library-rejects.ts'
import { CHUNK_LIMITS, sendInChunks } from '../logic/request-chunks.ts'
import { isUnkeptFailure, TRASH_STOPS } from '../logic/trash-report.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { deletePanel } from './delete-job-panel.ts'
import { jobStatus, phaseActions, phaseTone } from './delete-job-phase.ts'
import { endAnnouncement, progressAnnouncement, restoredAnnouncement, restoreFailedText, restoreLabelText, startAnnouncement, stripLines, timeLeftText, unreachableNote } from './delete-job-text.ts'
import { restoreReason } from './rejects-text.ts'
import { startFailure } from './start-failure.ts'
import { startInParts } from './start-in-parts.ts'
import { unkeptReason } from './trash-text.ts'

/** The photos answered before the time left is told (DELETE-005.24). */
const TIME_LEFT_AFTER = 30
const QUARTERS = 4
const RESTORED = 'restored'
/** The seconds before asking again when a step moved nothing (another worker holds the run) or the server could not be reached. */
const POLL_SECONDS = 2
const RETRY_SECONDS = 10
const PROTECTED = 'protected'
const SERVER_ENDS: ReadonlySet<string> = new Set(['done', 'stopped', 'failed'])
/** The run id of the pictures shown before the server answered the start, or after it refused it. */
const LOCAL_RUN = 'local'

/** The confirmed pictures as a run of the tab alone, all queued. */
function localRun(pictures: readonly QueuedPicture[], state: ServerRun['state']): ServerRun {
	return { id: LOCAL_RUN, state, total: pictures.length, answered: 0, reason: null, answers: [], pictures, queued: pictures.map(({ id }) => id) }
}

/** What the job calls: the server's run, restore, the clock and where it reports. */
export interface DeleteJobHooks {
	readonly run: RejectsRunApi
	readonly restore: (request: readonly RestoreRequest[]) => Promise<RestoreResponseFile[][]>
	readonly wait: (seconds: number) => Promise<void>
	readonly now: () => number
	readonly permanentDelete: () => boolean
	/** Whether a request's error says the originals are protected. */
	readonly protectedError: (error: unknown) => boolean
	readonly announce: (text: string) => void
	/** The file ids of the pictures an answer moved. */
	readonly answered: (fileIds: ReadonlySet<number>) => void
	readonly ended: () => void
}

export type { DeleteJobAction } from './delete-job-phase.ts'
export type { DeletePanel, FolderRow, UnkeptName } from './delete-job-panel.ts'

/** How the run ended, and the server's reason when it could not go on. */
interface Outcome {
	readonly end: QueueEnd
	readonly protectedEnd: boolean
}

const EMPTY_PROGRESS: QueueProgress = { total: 0, done: 0, moved: 0, skipped: 0, heldBack: 0, unkept: 0, failed: 0, files: 0, bytes: 0, folders: [] }

/** The app's delete-rejected run on the server, mirrored in the tab: its strip, panel, marks and job row (ADR 0108, DELETE-005.23 to .29, .44 to .49). */
export function useDeleteJob(hooks: DeleteJobHooks) {
	let driving: Promise<void> | null = null
	let cursor = 0
	let names = new Map<number, string>()
	let quarter = 0
	let moved = new Set<number>()
	let asked = new Set<number>()
	const queue = shallowRef<DeleteQueue | null>(null)
	const outcome = shallowRef<Outcome | null>(null)
	const unkept = shallowRef<UnkeptName[] | null>(null)
	let unkeptIds: number[] = []
	const restoring = shallowRef<SendProgress | null>(null)
	const restored = ref<number | null>(null)
	const problems = shallowRef<string[]>([])
	const hidden = ref(false)
	const expanded = ref(false)

	const progress = computed(() => (queue.value === null ? EMPTY_PROGRESS : queueProgress(queue.value)))
	const phase = computed<DeletePhase | null>(() => {
		if (queue.value === null) {
			return null
		}
		if (restoring.value !== null) {
			return 'restoring'
		}
		if (restored.value !== null) {
			return 'restored'
		}
		if (unkept.value !== null) {
			return 'asking'
		}
		if (outcome.value !== null) {
			return outcome.value.end
		}
		if (queue.value.stopping) {
			return 'stopping'
		}
		return progress.value.done === 0 ? 'checking' : 'running'
	})
	const timeLeft = computed(() => timeLeftText(queue.value === null ? null : remainingMs(queue.value, TIME_LEFT_AFTER)))
	const facts = computed<StripFacts>(() => ({
		folder: queue.value?.entries.find(({ state }) => state === PICTURE_STATE.queued)?.picture.folder ?? '',
		timeLeft: timeLeft.value,
		protectedEnd: outcome.value?.protectedEnd ?? false,
		restoreDone: restoring.value?.done ?? 0,
		restored: restored.value ?? 0,
	}))
	const lines = computed<[string, string]>(() => (phase.value === null ? ['', ''] : stripLines(phase.value, progress.value, facts.value)))
	const tone = computed(() => phaseTone(phase.value))
	const actions = computed<DeleteJobAction[]>(() => phaseActions(phase.value, progress.value.moved))
	const restoreLabel = computed(() => restoreLabelText(progress.value.moved))
	const panel = computed(() => deletePanel(phase.value, progress.value, outcome.value !== null, timeLeft.value, facts.value.folder, problems.value))
	const asking = computed(() => unkept.value)

	/** Keeps the queue's next state, tells which pictures moved, announces each quarter and asks about files the trash bin would not keep. */
	function changed(next: DeleteQueue) {
		queue.value = next
		const fresh = next.entries.filter(({ picture, state }) => state === PICTURE_STATE.moved && !moved.has(picture.id))
		if (fresh.length > 0) {
			fresh.forEach(({ picture }) => moved.add(picture.id))
			hooks.answered(new Set(fresh.flatMap(({ picture }) => picture.files.map(({ fileId }) => fileId))))
		}
		const { done, total } = progress.value
		const reached = total === 0 ? 0 : Math.floor(done * QUARTERS / total)
		if (reached > quarter && reached < QUARTERS) {
			hooks.announce(progressAnnouncement(done, total))
		}
		quarter = Math.max(quarter, reached)
		askUnkept(next)
	}

	/** Shows the warning for files the trash bin would not keep that were not asked about yet; the server goes on meanwhile (ADR 0036, DELETE-005.14). */
	function askUnkept(next: DeleteQueue) {
		if (!hooks.permanentDelete() || unkept.value !== null) {
			return
		}
		const entries = next.entries.filter(({ state, unkept: ids }) => state === PICTURE_STATE.unkept && ids.some((id) => !asked.has(id)))
		const files = entries.flatMap(({ unkept: ids, reason }) => ids.map((id) => ({ id, reason: reason !== null && isUnkeptFailure(reason) ? reason : 'noTrashBin' as const })))
		if (files.length === 0) {
			return
		}
		files.forEach(({ id }) => asked.add(id))
		unkeptIds = files.map(({ id }) => id)
		hidden.value = false
		unkept.value = files.map(({ id, reason }) => ({ name: names.get(id) ?? String(id), reason: unkeptReason(reason) }))
	}

	/** The queue with the server's answers since the cursor, and Stop as the server knows it. */
	function take(run: ServerRun, elapsedMs: number) {
		const answered = applyAnswers(queue.value!, run.answers, elapsedMs)
		cursor = run.answered
		changed(run.state === 'stopping' || run.state === 'stopped' ? stopQueue(answered) : answered)
	}

	/** Shows how the server's run ended; only an end seen live is announced and refreshes the folders. */
	function finish(run: ServerRun, live: boolean) {
		const ended = run.state === 'failed' ? endRest(queue.value!, TRASH_STOPS.notSent) : queue.value!
		changed(ended)
		const end = run.state === 'failed' ? QUEUE_END.failed : queueEnd(ended)
		outcome.value = { end, protectedEnd: run.reason === PROTECTED }
		if (end === QUEUE_END.partial || end === QUEUE_END.failed) {
			hidden.value = false
		}
		if (live) {
			hooks.announce(endAnnouncement(end, progress.value, facts.value))
			hooks.ended()
		}
	}

	/** Shows the run in full, as the server holds it; a run seen first here starts its counts afresh. */
	function show(run: ServerRun) {
		cursor = run.answered
		outcome.value = null
		quarter = 0
		changed(queueOfRun(run))
	}

	/** Steps the server's run while the tab is open, until it ends; another worker's run is followed by polling (DELETE-005.45). */
	function drive(): Promise<void> {
		driving ??= (async () => {
			try {
				for (;;) {
					const startedAt = hooks.now()
					let run: ServerRun | null
					try {
						run = await hooks.run.step(cursor)
					} catch (error) {
						logger.warn('Could not reach the delete run on the server', { error })
						problems.value = [unreachableNote()]
						await hooks.wait(RETRY_SECONDS)
						continue
					}
					problems.value = []
					if (run === null || run.id !== queue.value?.runId) {
						forget()
						return
					}
					take(run, hooks.now() - startedAt)
					if (SERVER_ENDS.has(run.state)) {
						finish(run, true)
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

	/** Starts the confirmed delete on the server, or adds it to the run that is on; the strip shows at once and the server answers the run in full (DELETE-005.23, .27, .44). */
	async function start(pictures: readonly QueuedPicture[], pictureNames: ReadonlyMap<number, string>): Promise<void> {
		names = new Map([...names, ...pictureNames])
		restored.value = null
		problems.value = []
		const fresh = queue.value === null || outcome.value !== null
		if (fresh) {
			hidden.value = false
			expanded.value = false
			outcome.value = null
			queue.value = queueOfRun(localRun(pictures, 'running'))
		}
		let started: PartedStart<ServerRun, QueuedPicture>
		try {
			const lost = (error: unknown) => logger.warn('The start of the delete run got no answer; sending it again', { error })
			started = await startInParts(pictures, { first: hooks.run.start, later: (part, run) => hooks.run.add(part, run.id), reread: () => hooks.run.status(0, true), lost })
		} catch (error) {
			logger.error('Could not start the delete run', { error })
			refused(pictures, fresh, hooks.protectedError(error), startFailure(error))
			return
		}
		const run = started.job
		if (run === null) {
			forget()
			return
		}
		if (fresh) {
			moved = new Set()
			asked = new Set()
		}
		show(run)
		if (started.unsent.length > 0) {
			changed(withUnsent(queue.value!, started.unsent, startFailure(started.error)))
		}
		hooks.announce(startAnnouncement(progress.value.total - progress.value.done))
		if (driving === null) {
			await drive()
		}
	}

	/** Shows a start that failed as a failed run of the confirmed pictures, each for `reason`; a run already shown only names the problem. */
	function refused(pictures: readonly QueuedPicture[], fresh: boolean, protectedEnd: boolean, reason: TrashFailure) {
		if (!fresh) {
			problems.value = [unreachableNote()]
			return
		}
		queue.value = endRest(queueOfRun(localRun(pictures, 'failed')), reason)
		outcome.value = { end: QUEUE_END.failed, protectedEnd }
		hidden.value = false
		hooks.announce(endAnnouncement(QUEUE_END.failed, progress.value, facts.value))
	}

	/** Takes up the user's run when the app opens, from this or another device: a running one goes on, an ended one shows its end (DELETE-005.46). */
	async function adopt(): Promise<void> {
		const run = await hooks.run.status(0, true)
		if (run === null || queue.value !== null) {
			return
		}
		show(run)
		if (SERVER_ENDS.has(run.state)) {
			finish(run, false)
			return
		}
		await drive()
	}

	/** Reloads the run in full after the server queued pictures again, and steps it. */
	async function again(request: (after: number) => Promise<ServerRun | null>): Promise<void> {
		if (await request(cursor) === null) {
			forget()
			return
		}
		const run = await hooks.run.status(0, true)
		if (run === null) {
			forget()
			return
		}
		show(run)
		await drive()
	}

	/** *Try again*: the server sends the failed photos again with the files of the start (DELETE-005.29). */
	async function retry(): Promise<void> {
		if (driving !== null || queue.value === null) {
			return
		}
		problems.value = []
		await again((after) => hooks.run.retry(after))
	}

	/** *Stop*: the server ends the run after the chunk in flight (DELETE-005.12). */
	async function stop(): Promise<void> {
		if (queue.value === null || outcome.value !== null) {
			return
		}
		changed(stopQueue(queue.value))
		const run = await hooks.run.stop(cursor)
		if (run !== null && driving === null) {
			take(run, 0)
			if (SERVER_ENDS.has(run.state)) {
				finish(run, true)
			}
		}
	}

	/** *Restore N*: brings back every photo the run moved as it was: rejected, or a RAW with its JPEG's flag (DELETE-005.19, DELETE-006.13). */
	async function restore(): Promise<void> {
		const entries = queue.value?.entries.filter(({ state }) => state === PICTURE_STATE.moved) ?? []
		const request = entries.map(({ picture }) => picture.files.map(({ fileId }) => fileId))
		const keeps = new Map<readonly number[], readonly number[] | undefined>(entries.map(({ picture }, index) => [request[index]!, picture.keep]))
		problems.value = []
		restoring.value = { done: 0, total: request.length }
		const sent = await sendInChunks(request, (chunk) => hooks.restore(chunk.map((files) => restorePicture(files, keeps.get(files)))), (step) => {
			restoring.value = { done: step, total: request.length }
		}, CHUNK_LIMITS)
		restoring.value = null
		if (sent.failure !== null) {
			logger.error('Could not restore the rejected photos', { error: sent.failure.error })
			problems.value = [restoreFailedText()]
			return
		}
		restored.value = restoredCount(sent.answers)
		problems.value = sent.answers.flat().filter(({ result }) => result !== RESTORED).map(({ fileId, result }) => `${names.get(fileId) ?? fileId}: ${restoreReason(result)}`)
		hooks.announce(restoredAnnouncement(restored.value))
		hooks.ended()
	}

	/** Leaves the strip without asking the server. */
	function forget(): void {
		queue.value = null
		outcome.value = null
		restored.value = null
		unkept.value = null
		problems.value = []
		expanded.value = false
		moved = new Set()
		asked = new Set()
		quarter = 0
		cursor = 0
	}

	/** *Close* of an ended run: the server forgets it, so it leaves the strip and Background jobs on every device (DELETE-005.15). */
	function close(): void {
		if (driving !== null || outcome.value === null) {
			return
		}
		if (queue.value?.runId !== LOCAL_RUN) {
			fireAndLog(hooks.run.dismiss(), 'Could not dismiss the delete run')
		}
		forget()
	}

	/** Answers the warning before deleting for good; only a confirm queues the files on the server again (ADR 0036). */
	function answerPermanent(yes: boolean): void {
		const ids = unkeptIds
		unkept.value = null
		unkeptIds = []
		if (yes && ids.length > 0) {
			fireAndLog(driving === null ? again((after) => hooks.run.permanent(ids, after)) : hooks.run.permanent(ids, cursor).then(() => undefined), 'Could not delete the files for good')
		} else if (queue.value !== null) {
			askUnkept(queue.value)
		}
	}

	/** *queued* for a picture of the files the run has not answered yet, else null (DELETE-005.26). */
	function markOf(fileIds: readonly number[]): 'queued' | null {
		const entry = queue.value?.entries.find(({ picture }) => picture.files.some(({ fileId }) => fileIds.includes(fileId)))
		return entry?.state === PICTURE_STATE.queued && outcome.value === null ? 'queued' : null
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
		asking,
		hidden,
		expanded,
		progress,
		job,
		start,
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
