// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyJob, CopyPhotoAnswer } from '../api/index.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job } from '../shared/jobs.ts'
import type { ToastAction } from '../shared/toast.ts'

import { computed, ref, shallowRef } from 'vue'
import { COPY_RESULT, COPY_STATE } from '../api/index.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { COPY_JOB_KIND } from '../shared/jobs.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { copyCountText, copyDetail, copyEndText, copyReason, copyTitle, copyUndoneText } from './copy-text.ts'

/** The seconds between two questions to the server about a running job. */
const COPY_POLL_SECONDS = 2

/** What the log says when following a copy job fails. */
export const COPY_FOLLOW_FAILED = 'Could not follow the copy job'

/** What the log says when copying the failed photos again fails. */
export const COPY_RETRY_FAILED = 'Could not copy the failed photos again'

/** Where the strip is: the run's phases, with the undo's. */
const COPY_PHASE = { RUNNING: 'running', STOPPING: 'stopping', DONE: 'done', PARTIAL: 'partial', STOPPED: 'stopped', FAILED: 'failed', UNDOING: 'undoing', UNDONE: 'undone' } as const
export type CopyPhase = Extract<RunState | 'undoing' | 'undone', (typeof COPY_PHASE)[keyof typeof COPY_PHASE]>

/** The buttons the panel offers for a phase. */
export const COPY_ACTION = { STOP: 'stop', HIDE: 'hide', OPEN: 'open', UNDO: 'undo', RETRY: 'retry', CLOSE: 'close' } as const
export type CopyAction = (typeof COPY_ACTION)[keyof typeof COPY_ACTION]

/** How the strip looks: the colour of its border and its icon. */
export const COPY_TONE = { OK: 'ok', RUNNING: 'running', WARN: 'warn' } as const

/** What the job follows and says: the server's calls, the clock, where it reports. */
export interface CopyJobHooks {
	readonly list: () => Promise<CopyJob[]>
	readonly get: (id: number) => Promise<CopyJob>
	readonly stop: (id: number) => Promise<CopyJob>
	readonly undo: (id: number) => Promise<CopyJob>
	readonly wait: (seconds: number) => Promise<void>
	/** The id of the last job the user closed, so a reopened page does not show it again. */
	readonly seen: { readonly get: () => number, readonly set: (id: number) => void }
	readonly toast: (message: string, action?: ToastAction | null, offer?: ToastAction) => void
	readonly error: (message: string, action?: ToastAction | null) => void
	/** Opens the target in Nextcloud's Files. */
	readonly openFolder: (path: string) => void
	/** Copies the photos again and returns when the retry job started; the photos are the ones of the failed ids. */
	readonly retry: (job: CopyJob) => Promise<void>
	/** Whether the failed photos of the job are in the open listing, so a retry can send them. */
	readonly retryable: (job: CopyJob) => boolean
	/** The name of a file of the open listing, for a file the server answers with no name (it was gone). */
	readonly nameOf?: (fileId: number) => string | null
	/** A job ended with copies in the library: the grid may list them. */
	readonly copied?: (job: CopyJob) => void
}

const ENDS: ReadonlySet<string> = new Set([COPY_STATE.DONE, COPY_STATE.STOPPED, COPY_STATE.FAILED, COPY_STATE.UNDONE])
const ACTIVE: ReadonlySet<string> = new Set([COPY_STATE.RUNNING, COPY_STATE.STOPPING, COPY_STATE.UNDOING])

/** Whether the job left files in the target: photos copied, or a half copy (MOVE-006.40). */
const leftFiles = (job: CopyJob) => job.counts.copied > 0 || job.halfCopy

/** Whether the job state is an end. */
function copyEnded(job: CopyJob): boolean {
	return ENDS.has(job.state)
}

/** The phase of a job: a done job with failed photos is partial, one with nothing copied failed. */
export function copyPhase(job: CopyJob): CopyPhase {
	if (job.state !== COPY_STATE.DONE) {
		return job.state
	}
	if (job.counts.failed === 0) {
		return COPY_PHASE.DONE
	}
	return job.counts.copied > 0 ? COPY_PHASE.PARTIAL : COPY_PHASE.FAILED
}

/** The photos that failed, with the name of the first file and the reason, for the panel's report (MOVE-006.34). */
export function failedPhotos(job: CopyJob, nameOf: (fileId: number) => string | null = () => null): { id: number, name: string, reason: string }[] {
	const failed = (photo: CopyPhotoAnswer) => photo.result === COPY_RESULT.FAILED
	return job.photos.filter(failed).map((photo) => {
		const file = photo.files.find((each) => each.result === COPY_RESULT.FAILED) ?? photo.files[0]
		const named = [file, ...photo.files].find((each) => each !== undefined && each.name !== '')
		return { id: photo.pictureId, name: named?.name ?? nameOf(photo.pictureId) ?? String(photo.pictureId), reason: copyReason(file?.reason) }
	})
}

/** The copy job the page follows: the server's job, its strip and panel, its end and its undo (MOVE-006.32 to .35). */
export function useCopyJob(hooks: CopyJobHooks) {
	const job = shallowRef<CopyJob | null>(null)
	const hidden = ref(false)
	const expanded = ref(false)
	let driving: Promise<void> | null = null
	/** Whether the job in view is a small copy that has no strip. */
	let quietly = false

	const phase = computed<CopyPhase | null>(() => (job.value === null ? null : copyPhase(job.value)))
	const active = computed(() => job.value !== null && ACTIVE.has(job.value.state))
	const progress = computed(() => {
		const current = job.value
		if (current === null) {
			return { done: 0, total: 0 }
		}
		return current.state === COPY_STATE.UNDOING ? { done: current.counts.undone, total: current.counts.undone + current.counts.copied } : { done: current.total - current.counts.pending, total: current.total }
	})
	const lines = computed<[string, string]>(() => (job.value === null ? ['', ''] : [copyTitle(job.value, phase.value!), copyDetail(job.value)]))
	const tone = computed(() => (phase.value === COPY_PHASE.DONE || phase.value === COPY_PHASE.UNDONE ? COPY_TONE.OK : active.value ? COPY_TONE.RUNNING : COPY_TONE.WARN))
	const failed = computed(() => (job.value === null ? [] : failedPhotos(job.value, hooks.nameOf)))
	const actions = computed<CopyAction[]>(() => {
		const current = job.value
		if (current === null) {
			return []
		}
		if (active.value) {
			return current.state === COPY_STATE.RUNNING ? [COPY_ACTION.STOP, COPY_ACTION.HIDE] : [COPY_ACTION.HIDE]
		}
		const some = leftFiles(current) && current.state !== COPY_STATE.UNDONE
		return [...(some ? [COPY_ACTION.OPEN, COPY_ACTION.UNDO] : []), ...(current.counts.failed > 0 && hooks.retryable(current) ? [COPY_ACTION.RETRY] : []), COPY_ACTION.CLOSE]
	})

	/** The toast of an ended job, with *Undo* and *Open folder* where there is a copy to undo or open. */
	function say(ended: CopyJob) {
		if (ended.state === COPY_STATE.UNDONE) {
			hooks.toast(copyUndoneText(ended))
			return
		}
		const text = copyEndText(ended)
		const undo = { label: t('honeycomb', 'Undo'), run: () => fireAndLog(undoJob(), 'Could not undo the copy after the message') }
		if (ended.counts.copied === 0) {
			hooks.error(text, leftFiles(ended) ? undo : null)
			return
		}
		hooks.toast(text, undo, { label: t('honeycomb', 'Open folder'), run: () => hooks.openFolder(ended.target) })
	}

	/** Asks the server for the job until it ends; a failed question is logged and asked again. */
	async function drive(first: CopyJob, announce: boolean) {
		let current = first
		job.value = current
		while (!copyEnded(current)) {
			await hooks.wait(COPY_POLL_SECONDS)
			try {
				current = await hooks.get(current.id)
				job.value = current
			} catch (error) {
				logger.error('Could not ask for the copy job', { error })
			}
		}
		if (announce) {
			say(current)
		}
		if (quietly) {
			hooks.seen.set(current.id)
		}
		if (current.counts.copied > 0) {
			hooks.copied?.(current)
		}
	}

	/** Follows a job from its start; resolves with the ended job. */
	function follow(started: CopyJob, { quiet = false, announce = true }: { quiet?: boolean, announce?: boolean } = {}): Promise<CopyJob> {
		hidden.value = quiet
		expanded.value = false
		quietly = quiet
		const own = drive(started, announce)
		driving = own.finally(() => {
			driving = null
		})
		return driving.then(() => job.value!)
	}

	/** Takes up the newest job a reopened page finds: a running one, or an ended one not closed yet (MOVE-006.33). */
	async function adopt() {
		const newest = (await hooks.list())[0]
		if (newest === undefined || driving !== null || (copyEnded(newest) && newest.id <= hooks.seen.get())) {
			return
		}
		fireAndLog(follow(newest, { announce: !copyEnded(newest) }), COPY_FOLLOW_FAILED)
	}

	/** Asks the server to stop the job after the photo in flight. */
	async function stopJob() {
		if (job.value === null || job.value.state !== COPY_STATE.RUNNING) {
			return
		}
		try {
			job.value = await hooks.stop(job.value.id)
		} catch (error) {
			logger.error('Could not stop the copy', { error })
			hooks.error(t('honeycomb', 'Could not stop the copy'))
		}
	}

	/** Asks the server to move the job's copies to the trash bin, and follows it to the end. */
	async function undoJob() {
		const current = job.value
		if (current === null || !copyEnded(current)) {
			return
		}
		try {
			await follow(await hooks.undo(current.id), { quiet: quietly })
		} catch (error) {
			logger.error('Could not undo the copy', { error })
			hooks.error(t('honeycomb', 'Could not take the copy back'))
		}
	}

	/** Forgets the ended job, so a reopened page does not show it again. */
	function close() {
		if (job.value !== null && copyEnded(job.value)) {
			hooks.seen.set(job.value.id)
			job.value = null
			expanded.value = false
			hidden.value = false
		}
	}

	/** Copies the failed photos again in a new job. */
	async function retry() {
		const current = job.value
		if (current !== null) {
			await hooks.retry(current)
		}
	}

	/** The status the job row shows: an undo runs, an undone job is done. */
	const rowStatus = () => (phase.value === COPY_PHASE.UNDOING ? COPY_PHASE.RUNNING : phase.value === COPY_PHASE.UNDONE ? COPY_PHASE.DONE : phase.value!)

	const asJob: Job = {
		kind: COPY_JOB_KIND,
		row: () => (job.value === null ? null : { title: lines.value[0], status: rowStatus(), done: progress.value.done, total: progress.value.total, detail: lines.value[1], pausable: false }),
		stop: () => fireAndLog(stopJob(), 'Could not stop the copy job'),
		open: () => {
			hidden.value = false
			expanded.value = true
		},
		dismiss: close,
	}

	/** What each button of the panel does. */
	const actionsOf: Record<CopyAction, () => void> = {
		stop: () => fireAndLog(stopJob(), 'Could not stop the copy'),
		hide: () => {
			hidden.value = true
			expanded.value = false
		},
		open: () => {
			if (job.value !== null) {
				hooks.openFolder(job.value.target)
			}
		},
		undo: () => fireAndLog(undoJob(), 'Could not undo the copy'),
		retry: () => fireAndLog(retry(), COPY_RETRY_FAILED),
		close,
	}

	return {
		job,
		phase,
		lines,
		tone,
		progress,
		failed,
		actions,
		active,
		hidden,
		expanded,
		countText: computed(() => copyCountText(progress.value.done, progress.value.total)),
		follow,
		adopt,
		stop: stopJob,
		undo: undoJob,
		retry,
		close,
		hide: () => {
			hidden.value = true
			expanded.value = false
		},
		open: () => {
			expanded.value = true
		},
		collapse: () => {
			expanded.value = false
		},
		openFolder: () => {
			if (job.value !== null) {
				hooks.openFolder(job.value.target)
			}
		},
		/** Runs a button of the panel. */
		act: (action: CopyAction) => {
			const run = actionsOf[action]
			run()
		},
		asJob,
	}
}

/** The copy job the page follows. */
export type CopyJobState = ReturnType<typeof useCopyJob>
