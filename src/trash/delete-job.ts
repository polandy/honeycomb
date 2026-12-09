// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { RestoreResponseFile } from '../api/rejects.ts'
import type { DeleteRun, DeleteRunHooks, DeleteRunOutcome } from '../logic/delete-queue-run.ts'
import type { DeleteQueue, QueuedPicture, QueueProgress } from '../logic/delete-queue.ts'
import type { SendProgress } from '../logic/request-chunks.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { DeletePhase, StripFacts } from './delete-job-text.ts'

import { computed, ref, shallowRef } from 'vue'
import { createDeleteRun } from '../logic/delete-queue-run.ts'
import { createQueue, failedPictures, nextChunk, PICTURE_STATE, QUEUE_END, queueProgress, remainingMs } from '../logic/delete-queue.ts'
import { restoredCount } from '../logic/library-rejects.ts'
import { CHUNK_LIMITS, sendInChunks } from '../logic/request-chunks.ts'
import { isUnkeptFailure } from '../logic/trash-report.ts'
import { logger } from '../shared/logger.ts'
import { countText, endAnnouncement, folderCause, folderName, movedSizeText, panelTitle, partialNote, progressAnnouncement, relistFailedText, restoredAnnouncement, restoreFailedText, restoreLabelText, runningNote, startAnnouncement, stripLines, timeLeftText } from './delete-job-text.ts'
import { restoreReason } from './rejects-text.ts'
import { unkeptReason } from './trash-text.ts'

/** The photos answered before the time left is told (DELETE-005.24). */
const TIME_LEFT_AFTER = 30
const QUARTERS = 4
const RESTORED = 'restored'

/** What the job calls: the trash and restore requests, the fresh listing for Try again, the clock and where it reports. */
export interface DeleteJobHooks {
	readonly send: DeleteRunHooks['send']
	readonly restore: (request: readonly (readonly number[])[]) => Promise<RestoreResponseFile[][]>
	/** The failed pictures listed afresh; one no longer rejected is left out. */
	readonly relist: (failed: readonly QueuedPicture[]) => Promise<QueuedPicture[]>
	readonly wait: (seconds: number) => Promise<void>
	readonly now: () => number
	readonly permanentDelete: () => boolean
	/** Whether a request's error ends the run at once (originals protected). */
	readonly protectedError: (error: unknown) => boolean
	readonly announce: (text: string) => void
	/** The file ids of the pictures an answer moved. */
	readonly answered: (fileIds: ReadonlySet<number>) => void
	readonly ended: () => void
}

/** The strip's buttons and the panel's footer actions. */
export type DeleteJobAction = 'stop' | 'hide' | 'restore' | 'retry' | 'close'

/** One folder row of the panel. */
export interface FolderRow {
	readonly name: string
	readonly count: string
	readonly done: number
	readonly failed: number
	readonly total: number
	readonly state: 'queued' | 'current' | 'done' | 'partial' | 'failed'
	readonly cause: string
}

/** What the panel shows. */
export interface DeletePanel {
	readonly title: string
	readonly count: string
	readonly moved: string
	readonly timeLeft: string
	readonly note: string
	readonly folders: readonly FolderRow[]
	readonly problems: readonly string[]
}

/** A file the trash bin would not keep, as the warning names it. */
export interface UnkeptName {
	readonly name: string
	readonly reason: string
}

const EMPTY_PROGRESS: QueueProgress = { total: 0, done: 0, moved: 0, skipped: 0, unkept: 0, failed: 0, files: 0, bytes: 0, folders: [] }

/** The app's background delete run over the delete queue: its strip, panel, marks and job row (ADR 0093, DELETE-005.23 to .32). */
export function useDeleteJob(hooks: DeleteJobHooks) {
	let run: DeleteRun | null = null
	let driving: Promise<void> | null = null
	let names = new Map<number, string>()
	let quarter = 0
	let moved = new Set<number>()
	const queue = shallowRef<DeleteQueue | null>(null)
	const outcome = shallowRef<DeleteRunOutcome | null>(null)
	const waiting = ref(false)
	const unkept = shallowRef<{ files: UnkeptName[], resolve: (yes: boolean) => void } | null>(null)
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
		if (outcome.value !== null) {
			return outcome.value.end
		}
		if (unkept.value !== null) {
			return 'asking'
		}
		if (queue.value.stopping) {
			return 'stopping'
		}
		if (waiting.value) {
			return 'waiting'
		}
		return progress.value.done === 0 ? 'checking' : 'running'
	})
	const timeLeft = computed(() => timeLeftText(queue.value === null ? null : remainingMs(queue.value, TIME_LEFT_AFTER)))
	const facts = computed<StripFacts>(() => ({
		folder: queue.value?.entries.find(({ state }) => state === PICTURE_STATE.sent || state === PICTURE_STATE.queued)?.picture.folder ?? '',
		timeLeft: timeLeft.value,
		protectedEnd: outcome.value !== null && outcome.value.end === QUEUE_END.failed && hooks.protectedError(outcome.value.error),
		restoreDone: restoring.value?.done ?? 0,
		restored: restored.value ?? 0,
	}))
	const lines = computed<[string, string]>(() => (phase.value === null ? ['', ''] : stripLines(phase.value, progress.value, facts.value)))
	const tone = computed(() => {
		switch (phase.value) {
			case 'done':
			case 'restored':
				return 'ok'
			case 'partial':
				return 'warn'
			case 'failed':
				return 'error'
			default:
				return 'neutral'
		}
	})
	const actions = computed<DeleteJobAction[]>(() => {
		switch (phase.value) {
			case 'checking':
			case 'running':
			case 'waiting':
			case 'asking':
				return ['stop', 'hide']
			case 'done':
			case 'stopped':
				return progress.value.moved > 0 ? ['restore', 'close'] : ['close']
			case 'partial':
				return ['restore', 'retry', 'close']
			case 'failed':
			case 'restored':
				return ['close']
			default:
				return []
		}
	})
	const restoreLabel = computed(() => restoreLabelText(progress.value.moved))
	const panel = computed<DeletePanel>(() => ({
		title: panelTitle(phase.value ?? 'checking'),
		count: countText(progress.value.done, progress.value.total),
		moved: movedSizeText(progress.value.files, progress.value.bytes),
		timeLeft: outcome.value === null ? timeLeft.value : '',
		note: phase.value === 'partial' ? partialNote(progress.value.failed) : outcome.value === null ? runningNote() : '',
		folders: progress.value.folders.map((folder) => ({
			name: folderName(folder.folder),
			count: `${folder.done} of ${folder.total}`,
			done: folder.done,
			failed: folder.failed,
			total: folder.total,
			state: folderState(folder.done, folder.failed, folder.total, folder.folder === facts.value.folder),
			cause: folderCause(folder.reasons),
		})),
		problems: problems.value,
	}))
	const asking = computed(() => unkept.value?.files ?? null)

	/** Keeps the queue's next state, tells which pictures moved and announces each quarter. */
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
	}

	/** Asks before deleting for good what the trash bin would not keep; the run waits for the answer (ADR 0036). */
	function confirmPermanent(fileIds: readonly number[]): Promise<boolean> {
		const reasons = new Map(queue.value!.entries.flatMap(({ unkept: ids, reason }) => (reason !== null && isUnkeptFailure(reason) ? ids.map((id) => [id, reason] as const) : [])))
		hidden.value = false
		return new Promise((resolve) => {
			unkept.value = { files: fileIds.map((id) => ({ name: names.get(id) ?? String(id), reason: unkeptReason(reasons.get(id)!) })), resolve }
		})
	}

	/** Runs the queue until it ends, then shows and announces the end. */
	function drive(): Promise<void> {
		driving ??= (async () => {
			const current = run!
			let result = await current.run()
			while (nextChunk(current.queue()).length > 0) {
				result = await current.run()
			}
			driving = null
			if (run !== current) {
				return
			}
			outcome.value = result
			if (result.end === QUEUE_END.partial || result.end === QUEUE_END.failed) {
				hidden.value = false
			}
			hooks.announce(endAnnouncement(result.end, progress.value, facts.value))
			hooks.ended()
		})()
		return driving
	}

	/** Queues the pictures of a confirmed delete: a new run, or more for the run that is on (DELETE-005.23, .27). */
	function start(pictures: readonly QueuedPicture[], pictureNames: ReadonlyMap<number, string>): Promise<void> {
		names = new Map([...names, ...pictureNames])
		outcome.value = null
		restored.value = null
		problems.value = []
		if (run === null) {
			hidden.value = false
			expanded.value = false
			run = createDeleteRun(createQueue(`trash-${hooks.now()}`, pictures), {
				send: hooks.send,
				wait: hooks.wait,
				now: hooks.now,
				changed,
				waiting: (seconds) => {
					waiting.value = seconds !== null
				},
				...(hooks.permanentDelete() ? { confirmPermanent } : {}),
				ends: hooks.protectedError,
			})
			queue.value = run.queue()
		} else {
			run.append(pictures)
		}
		hooks.announce(startAnnouncement(progress.value.total - progress.value.done))
		return drive()
	}

	/** *Try again*: the failed photos listed afresh, sent from one picture again (DELETE-005.29, .32). */
	async function retry(): Promise<void> {
		const current = run
		if (current === null || driving !== null) {
			return
		}
		try {
			current.retry(await hooks.relist(failedPictures(current.queue())))
		} catch (error) {
			logger.error('Could not list the failed photos again', { error })
			problems.value = [relistFailedText()]
			return
		}
		outcome.value = null
		problems.value = []
		quarter = 0
		await drive()
	}

	/** *Restore N*: brings back every photo the run moved, as it was before, rejected (DELETE-005.19). */
	async function restore(): Promise<void> {
		const entries = queue.value?.entries.filter(({ state }) => state === PICTURE_STATE.moved) ?? []
		const request = entries.map(({ picture }) => picture.files.filter(({ permanent }) => permanent !== true).map(({ fileId }) => fileId)).filter((files) => files.length > 0)
		problems.value = []
		restoring.value = { done: 0, total: request.length }
		const sent = await sendInChunks(request, hooks.restore, (step) => {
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

	/** *Close*: the ended run leaves the strip and Background jobs. */
	function close(): void {
		if (driving !== null) {
			return
		}
		run = null
		queue.value = null
		outcome.value = null
		restored.value = null
		problems.value = []
		expanded.value = false
		moved = new Set()
		quarter = 0
	}

	/** Answers the warning before deleting for good; the run goes on either way. */
	function answerPermanent(yes: boolean): void {
		const asked = unkept.value
		unkept.value = null
		asked?.resolve(yes)
	}

	/** *queued* or *moving* for a picture of the files, else null (DELETE-005.26). */
	function markOf(fileIds: readonly number[]): 'queued' | 'moving' | null {
		const entry = queue.value?.entries.find(({ picture }) => picture.files.some(({ fileId }) => fileIds.includes(fileId)))
		switch (entry?.state) {
			case PICTURE_STATE.queued:
				return 'queued'
			case PICTURE_STATE.sent:
				return 'moving'
			default:
				return null
		}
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
		stop: () => run?.stop(),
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
		keep: (fileIds: readonly number[]) => run?.keep(fileIds),
		answerPermanent,
		markOf,
	}
}

/** The background job of the app's delete runs. */
export type DeleteJob = ReturnType<typeof useDeleteJob>

/** A folder row's state: failed or partial with failures, done when all answered, current while its photos are sent. */
function folderState(done: number, failed: number, total: number, current: boolean): FolderRow['state'] {
	if (failed > 0 && done === total) {
		return failed === total ? 'failed' : 'partial'
	}
	if (done === total) {
		return 'done'
	}
	return current ? 'current' : 'queued'
}

/** The job status Background jobs shows for a phase. */
function jobStatus(phase: DeletePhase): JobRow['status'] {
	switch (phase) {
		case 'done':
		case 'restored':
			return 'done'
		case 'partial':
		case 'stopped':
		case 'failed':
			return phase
		case 'stopping':
			return 'stopping'
		default:
			return 'running'
	}
}
