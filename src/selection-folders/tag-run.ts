// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobStatus } from '../shared/feedback.ts'
import type { Job, JobRow } from '../shared/jobs.ts'
import type { BreakReason, RunAsk } from './scan-break.ts'
import type { ServerRunApi } from './server-run.ts'
import type { TagFailureReason } from './tag-actions.ts'
import type { TagTarget } from './tag-plan.ts'
import type { TagRun, TagStatus } from './tag-run-api.ts'

import { computed, ref, shallowRef } from 'vue'
import { JOB_STATUS } from '../shared/feedback.ts'
import { tagJobTitle, untagJobTitle } from './selection-folders-text.ts'
import { useServerRun } from './server-run.ts'
import { IDLE, TAG_FAILURE, TAG_MODE, TAGGED } from './tag-actions.ts'
import { logKey } from './tag-log.ts'

/** A file the run could not write. */
export interface TagFailure {
	readonly fileId: number
	readonly path: string
	readonly reason: TagFailureReason
}

/** What a run did: the photos done and each failure. */
export interface TagReport {
	readonly done: number
	readonly failed: readonly TagFailure[]
}

/** The server calls step 1 and *Remove these tags* need. */
export interface TagRunApi extends ServerRunApi<TagStatus> {
	readonly start: (folderIds: readonly number[], targets: readonly TagTarget[]) => Promise<TagStatus>
	readonly remove: (folderIds: readonly number[]) => Promise<TagStatus>
	/** Tries the failed photos of the ended run again. */
	readonly retry: (runId: string) => Promise<TagStatus>
	/** The run log with the open entries of every run. */
	readonly latest: () => Promise<TagRun | null>
}

/** What the run tells the page. */
export interface TagRunTells {
	readonly error: (error: unknown) => void
	/** The run the page went along with ended or broke, or did not start. */
	readonly ended: () => void
	/** The page found a run that ended while it was away. */
	readonly found: () => void
	/** The start was refused; answers whether the user was told why, so the page shows what it showed before. */
	readonly refused: (error: unknown) => boolean
	/** The failed photos could not be tried again. */
	readonly notRetried: (error: unknown) => void
	readonly unsent: (ask: RunAsk, error: unknown) => void
}

/** Whether trying the photo again can succeed; a photo that is gone needs a new scan. */
export const canRetry = (failure: TagFailure): boolean => failure.reason !== TAG_FAILURE.MISSING

/** Whether the later answer brought anything new. */
const moved = (before: TagStatus, after: TagStatus) => before.runId !== after.runId || before.done !== after.done || before.failedCount !== after.failedCount

/** Step 1 and *Remove these tags*, which run on the server and go on with the page closed (SELFOLDERS-004.17, ADR 0134). */
export function useTagRun(api: TagRunApi, tells: TagRunTells) {
	const run = shallowRef<TagRun | null>(null)
	/** The start on its way, or the one that failed: its run is not the server's yet. */
	const pending = ref<Pick<TagStatus, 'mode' | 'done' | 'total'> | null>(null)
	/** The photos the last tagging could not tag; they stay while the next one runs. */
	const failedIds = shallowRef<readonly number[]>([])
	/** The photos the last tagging logged but did not write, as `logKey` (SELFOLDERS-005.15). */
	const unreached = shallowRef<ReadonlySet<string>>(new Set())
	let reads = 0
	let newest = 0

	/** Reads the run log; an answer older than one already shown is not shown. */
	async function readLog() {
		const read = ++reads
		try {
			const answer = await api.latest()
			if (read > newest) {
				newest = read
				run.value = answer
			}
		} catch (error) {
			tells.error(error)
		}
	}

	/** Takes what an ended run left behind, then the log it wrote. */
	async function settle(ended: TagStatus | null) {
		if (ended?.mode === TAG_MODE.TAG) {
			failedIds.value = ended.failed.map((failure) => failure.fileId)
			unreached.value = new Set(ended.unreached.map(({ folderId, fileId }) => logKey(folderId, fileId)))
		}
		await readLog()
	}

	const server = useServerRun<TagStatus>(api, {
		idOf: (status) => status.runId,
		isUnfinished: (status) => status.state !== JOB_STATUS.DONE && status.state !== JOB_STATUS.STOPPED,
		moved,
		progressed: () => Promise.resolve(),
		ended: async (status) => {
			await settle(status)
			if (status !== null) {
				tells.ended()
			}
		},
		found: async (status, before) => {
			await settle(status)
			if (before === null) {
				tells.found()
			}
		},
		gone: async (): Promise<TagStatus | null> => {
			await readLog()
			return null
		},
	}, tells.error, tells.unsent)

	const status = computed<typeof IDLE | JobStatus>(() => {
		const now = server.status.value
		return now === JOB_STATUS.DONE && (server.current.value?.failedCount ?? 0) > 0 ? JOB_STATUS.PARTIAL : now
	})
	const mode = computed(() => (pending.value ?? server.current.value)?.mode ?? TAG_MODE.TAG)
	/** Why the run does not go on, so the page offers *Resume*. */
	const broken = computed<BreakReason | null>(() => (pending.value !== null || status.value === IDLE ? null : server.broken.value))
	/** The photos handled so far, the failed ones included, of all. */
	const place = computed(() => {
		const now = server.current.value
		if (status.value === IDLE) {
			return null
		}
		return pending.value ?? (now === null ? null : { done: now.done + now.failedCount, total: now.total })
	})
	/** What an ended run did; null while one is on, broke or did not start. */
	const report = computed<TagReport | null>(() => {
		const now = server.current.value
		const ended = status.value === JOB_STATUS.DONE || status.value === JOB_STATUS.PARTIAL || status.value === JOB_STATUS.STOPPED
		return ended && now !== null ? { done: now.done, failed: now.failed } : null
	})
	const retryable = computed(() => mode.value === TAG_MODE.TAG && (report.value?.failed.some(canRetry) ?? false))

	/** Whether tags written for the folder are not all taken off: its tag is fixed (SELFOLDERS-004.8). */
	function written(folderId: number): boolean {
		return run.value?.entries.some((entry) => entry.folderId === folderId && entry.action === TAGGED && entry.removedAt === null) === true
	}

	/** Sends a start, shown as `first` until the server answers; `refused` tells whether the user knows why it did not start. */
	async function begin(first: Pick<TagStatus, 'mode' | 'done' | 'total'>, send: () => Promise<TagStatus>, refused: (error: unknown) => boolean) {
		await server.start(async () => {
			pending.value = first
			const answer = await send()
			pending.value = null
			return answer
		}, undefined, (error) => {
			if (refused(error)) {
				pending.value = null
				return true
			}
			tells.ended()
			return false
		})
	}

	/** Tags the targets in a new run over the folders. */
	const start = (targets: readonly TagTarget[], folderIds: readonly number[]) => begin({ mode: TAG_MODE.TAG, done: 0, total: targets.length }, () => api.start(folderIds, targets), tells.refused)

	/** Takes the logged tags of the folders off their `total` photos (SELFOLDERS-004.7). */
	const remove = (folderIds: readonly number[], total: number) => begin({ mode: TAG_MODE.REMOVE, done: 0, total }, () => api.remove(folderIds), tells.refused)

	/** Tries the photos that failed again in the same run, but none that is gone. */
	async function retryFailed() {
		const now = server.current.value
		if (now === null || !retryable.value) {
			return
		}
		const gone = now.failed.filter((failure) => !canRetry(failure)).length
		await begin({ mode: now.mode, done: now.done + gone, total: now.total }, () => api.retry(now.runId), (error) => {
			tells.notRetried(error)
			return true
		})
	}

	/** Takes the ended run off the job list, on every device. */
	function dismiss() {
		server.dismiss()
		if (status.value === IDLE) {
			pending.value = null
		}
	}

	/** The run in the job list, null without one. */
	function row(): JobRow | null {
		const at = place.value
		if (at === null || status.value === IDLE) {
			return null
		}
		return { title: mode.value === TAG_MODE.TAG ? tagJobTitle() : untagJobTitle(), status: status.value, done: at.done, total: at.total, detail: '', pausable: true, resumable: broken.value !== null }
	}

	const job: Job = { kind: 'selection-folders-tag', row, ...server.steer, dismiss }

	return { status, mode, run, report, place, failedIds, unreached, retryable, broken, job, readLog, written, attach: server.attach, start, retryFailed, remove, pause: server.pause, resume: server.resume, stop: server.stop, dismiss }
}
