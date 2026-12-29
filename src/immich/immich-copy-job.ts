// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyRequest } from '../api/immich-copy.ts'
import type { CopyAnswer, CopyItem, CopyQueue, CopyReason } from '../logic/immich-copy-queue.ts'
import type { RemovalItem, RemovalResult, RemovalRun } from '../logic/immich-remove-queue.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { JobStatus } from '../shared/feedback.ts'
import type { Job } from '../shared/jobs.ts'
import type { RestoreRunContext } from './immich-restore-run.ts'

import { computed, ref, shallowRef } from 'vue'
import { answerItem, copyEnd, copyProgress, createCopyQueue, failItem, markCopying, nextItem, NO_SIDECAR, reloadedQueue, requeue, settleQueue, stopQueue } from '../logic/immich-copy-queue.ts'
import { restoreCopy, serialiseCopy, StoredCopyError, storedCopyKey } from '../logic/immich-copy-storage.ts'
import { isRestore, restoreProgress } from '../logic/immich-restore-queue.ts'
import { RequestTimeoutError } from '../logic/timed-request.ts'
import { readStored, removeStored, writeStored } from '../shared/browser-storage.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { SidecarNotWrittenError } from './immich-copy-sidecar.ts'
import { copyDetail, copyHeadline } from './immich-copy-text.ts'
import { useRemovalRun } from './immich-remove-run.ts'
import { removalDetail, removalHeadline } from './immich-remove-text.ts'
import { useRestoreRun } from './immich-restore-run.ts'

/** After this many requests in a row without an answer no further picture is sent. */
const FAILURES_IN_ROW = 3
/** The most originals read from Immich at once. */
const PARALLEL_COPIES = 2

/** What the copy job asks of the server: one picture copied and verified (IMMICH-008.12). */
export type CopyPicture = (connectionId: string, request: CopyRequest) => Promise<CopyAnswer>

/** What the removal asks of the server: one block moved to Immich's trash (IMMICH-009). */
export type RemovePictures = (connectionId: string, assetIds: readonly string[]) => Promise<RemovalResult[]>

/** What *Restore in Immich* asks of the server: one block taken back out of Immich's trash (IMMICH-009.22). */
export type RestorePictures = RestoreRunContext['restore']

/** The job's seams: the copy, removal and restore requests, the browser's storage and the user whose run it keeps. */
export interface CopyJobContext {
	readonly copy: CopyPicture
	readonly remove: RemovePictures
	readonly restore: RestorePictures
	readonly storage: BrowserStorage
	readonly user: string | null
}

/** The move to Nextcloud's copy run in the job strip: one picture per request, two at a time, Stop between pictures, kept for a resume after a reload (IMMICH-008.21, ADR 0093). */
export function useImmichCopyJob(context: CopyJobContext) {
	const queue = shallowRef<CopyQueue | null>(null)
	const status = ref<JobStatus | null>(null)
	const panelOpen = ref(false)
	const busy = computed(() => status.value === 'running' || status.value === 'stopping')
	const key = context.user === null ? null : storedCopyKey(context.user)

	/** Keeps the queue, in the browser's storage too. */
	function set(next: CopyQueue) {
		queue.value = next
		if (key !== null) {
			writeStored(context.storage, key, serialiseCopy(next))
		}
	}

	/** The copy request of one picture. */
	function request(run: CopyQueue, item: CopyItem): CopyRequest {
		return {
			target: run.target,
			picture: { folder: item.folder, name: item.name, files: item.members, sidecar: item.sidecar?.extension ?? null },
			sidecar: item.sidecar?.bytes ?? null,
			conflict: item.conflict,
			...(item.before === true ? { before: true } : {}),
		}
	}

	const removal = useRemovalRun({ remove: context.remove, queue, set, status })
	const { restore } = useRestoreRun({ restore: context.restore, queue, set, status })

	/** Runs what waits: the removal once it started, else the copy. */
	async function drive() {
		await (queue.value!.removal === null ? driveCopy() : removal.drive())
	}

	/** Copies the pictures, two at a time, until none waits, Stop, or too many failures in a row (IMMICH-008.31). */
	async function driveCopy() {
		status.value = 'running'
		let failures = 0
		const inFlight = new Set<Promise<void>>()
		const copyOne = async (item: CopyItem) => {
			try {
				const answer = await context.copy(queue.value!.connectionId, request(queue.value!, item))
				// The queue is read after the answer, so a Stop asked meanwhile holds.
				set(answerItem(queue.value!, item.key, answer))
				failures = 0
			} catch (error) {
				logger.warn('A picture of the copy to Nextcloud failed', { error })
				set(failItem(queue.value!, item.key, reasonOf(error)))
				if (++failures >= FAILURES_IN_ROW) {
					set(stopQueue(queue.value!))
				}
			}
		}
		const fill = () => {
			for (let item = nextItem(queue.value!); item !== null && inFlight.size < PARALLEL_COPIES; item = nextItem(queue.value!)) {
				set(markCopying(queue.value!, item.key))
				const running = copyOne(item).finally(() => inFlight.delete(running))
				inFlight.add(running)
			}
		}
		for (fill(); inFlight.size > 0; fill()) {
			await Promise.race(inFlight)
		}
		set(settleQueue(queue.value!))
		status.value = copyEnd(queue.value!)
	}

	/** Starts a run of the queue, the panel open. */
	function start(run: CopyQueue) {
		set(run)
		panelOpen.value = true
		fireAndLog(drive(), 'Could not copy the photos to Nextcloud')
	}

	/** Goes on with the waiting pictures of a paused run (IMMICH-008.23). */
	function resume() {
		if (queue.value !== null && status.value === 'paused') {
			fireAndLog(drive(), 'Could not copy the photos to Nextcloud')
		}
	}

	/** Lets the pictures in flight finish and starts no other (IMMICH-008.21). */
	function stop() {
		if (queue.value !== null && queue.value.removal !== null) {
			removal.stop()
			return
		}
		if (queue.value !== null && status.value === 'running') {
			status.value = 'stopping'
			set(stopQueue(queue.value))
		}
		if (status.value === 'paused' && queue.value !== null) {
			set(settleQueue(queue.value))
			status.value = copyEnd(queue.value)
		}
	}

	/** Starts the confirmed removal of the run's verified pictures from Immich (IMMICH-009.2). */
	function startRemoval() {
		if (queue.value !== null && queue.value.removal === null && ended()) {
			removal.start(queue.value)
		}
	}

	/** Starts the confirmed removal of *In Nextcloud* pictures chosen later in the grid, as a run of its own (IMMICH-009.18). */
	function startLater(runId: string, connectionId: string, pictures: readonly Omit<RemovalItem, 'state' | 'reason'>[]) {
		if (!busy.value && pictures.length > 0) {
			removal.start(createCopyQueue(runId, connectionId, '', []), pictures)
			panelOpen.value = true
		}
	}

	/** Ends the run as a copy; the removal stays offered on the job row (IMMICH-009.6). */
	function keep() {
		if (queue.value !== null && queue.value.removal === null && ended()) {
			set({ ...queue.value, kept: true })
		}
	}

	/** Whether the run has settled. */
	function ended() {
		return status.value !== null && status.value !== 'running' && status.value !== 'stopping' && status.value !== 'paused'
	}

	/** Copies the failed pictures again, or those Stop left (IMMICH-008.22). */
	function again(which: 'failed' | 'notCopied') {
		if (queue.value !== null && queue.value.removal === null && status.value !== 'running' && status.value !== 'stopping') {
			set({ ...requeue(queue.value, [which]), kept: false, restored: false })
			fireAndLog(drive(), 'Could not copy the photos to Nextcloud')
		}
	}

	/** Forgets an ended run. */
	function dismiss() {
		if (status.value !== 'running' && status.value !== 'stopping') {
			queue.value = null
			status.value = null
			panelOpen.value = false
			if (key !== null) {
				removeStored(context.storage, key)
			}
		}
	}

	/** Shows a run a reload interrupted as paused with *Resume*, an ended one as it ended (IMMICH-008.23). */
	function offerStored() {
		if (key === null || queue.value !== null) {
			return
		}
		const text = readStored(context.storage, key)
		if (text === null) {
			return
		}
		try {
			const stored = reloadedQueue(restoreCopy(text))
			queue.value = stored
			status.value = stored.removal === null ? (nextItem(stored) === null ? copyEnd(settleQueue(stored)) : 'paused') : removal.reloaded(stored.removal)
			panelOpen.value = true
		} catch (error) {
			if (!(error instanceof StoredCopyError)) {
				throw error
			}
			logger.warn('Dropped a stored copy run it cannot read', { error })
			removeStored(context.storage, key)
		}
	}

	const progress = computed(() => (queue.value === null ? null : copyProgress(queue.value)))
	const run = computed<RemovalRun | null>(() => queue.value?.removal ?? null)
	const headline = computed(() => (queue.value === null || status.value === null ? '' : run.value === null ? copyHeadline(queue.value, status.value) : removalHeadline(run.value, status.value)))
	const detail = computed(() => (queue.value === null || status.value === null ? '' : run.value === null ? copyDetail(queue.value, status.value) : removalDetail(run.value, status.value)))

	const job: Job = {
		kind: 'immich-copy',
		row: () => (queue.value === null || status.value === null ? null : { title: headline.value, status: status.value, ...counts(), detail: detail.value }),
		resume,
		stop,
		open: () => {
			panelOpen.value = true
		},
		dismiss,
	}

	/** The done and total photos of the stage that runs. */
	function counts() {
		const shown = run.value === null ? progress.value! : isRestore(run.value) ? restoreProgress(run.value) : removal.progress.value!
		return { done: shown.settled, total: shown.total }
	}

	return { queue, status, panelOpen, progress, removal: removal.progress, run, headline, detail, job, start, resume, stop, again, againRemoval: removal.again, startRemoval, startLater, restore, keep, dismiss, offerStored, busy }
}

/** Why a picture whose copy threw failed. */
function reasonOf(error: unknown): CopyReason {
	if (error instanceof SidecarNotWrittenError) {
		return NO_SIDECAR
	}
	return error instanceof RequestTimeoutError ? 'noAnswer' : 'failed'
}

/** The copy job of the app. */
export type ImmichCopyJob = ReturnType<typeof useImmichCopyJob>
