// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyRequest } from '../api/immich-copy.ts'
import type { CopyAnswer, CopyItem, CopyQueue } from '../logic/immich-copy-queue.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { JobStatus } from '../shared/feedback.ts'
import type { Job } from '../shared/jobs.ts'

import { computed, ref, shallowRef } from 'vue'
import { answerItem, copyEnd, copyProgress, failItem, markCopying, nextItem, reloadedQueue, requeue, settleQueue, stopQueue } from '../logic/immich-copy-queue.ts'
import { restoreCopy, serialiseCopy, StoredCopyError, storedCopyKey } from '../logic/immich-copy-storage.ts'
import { RequestTimeoutError } from '../logic/timed-request.ts'
import { readStored, removeStored, writeStored } from '../shared/browser-storage.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { copyDetail, copyHeadline } from './immich-copy-text.ts'

/** After this many requests in a row without an answer no further picture is sent. */
const FAILURES_IN_ROW = 3

/** What the copy job asks of the server: one picture copied and verified (IMMICH-008.12). */
export type CopyPicture = (connectionId: string, request: CopyRequest) => Promise<CopyAnswer>

/** The job's seams: the copy request, the browser's storage and the user whose run it keeps. */
export interface CopyJobContext {
	readonly copy: CopyPicture
	readonly storage: BrowserStorage
	readonly user: string | null
}

/** The move to Nextcloud's copy run in the job strip: one picture per request, Stop between pictures, kept for a resume after a reload (IMMICH-008.21, ADR 0093). */
export function useImmichCopyJob(context: CopyJobContext) {
	const queue = shallowRef<CopyQueue | null>(null)
	const status = ref<JobStatus | null>(null)
	const panelOpen = ref(false)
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
		}
	}

	/** Copies picture after picture until none waits, Stop, or too many failures in a row. */
	async function drive() {
		status.value = 'running'
		let failures = 0
		for (let item = nextItem(queue.value!); item !== null; item = nextItem(queue.value!)) {
			set(markCopying(queue.value!, item.key))
			try {
				const answer = await context.copy(queue.value!.connectionId, request(queue.value!, item))
				// The queue is read after the answer, so a Stop asked meanwhile holds.
				set(answerItem(queue.value!, item.key, answer))
				failures = 0
			} catch (error) {
				logger.warn('A picture of the copy to Nextcloud failed', { error })
				set(failItem(queue.value!, item.key, error instanceof RequestTimeoutError ? 'noAnswer' : 'failed'))
				if (++failures >= FAILURES_IN_ROW) {
					set(stopQueue(queue.value!))
				}
			}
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

	/** Lets the picture in flight finish and starts no other (IMMICH-008.21). */
	function stop() {
		if (queue.value !== null && status.value === 'running') {
			status.value = 'stopping'
			set(stopQueue(queue.value))
		}
		if (status.value === 'paused' && queue.value !== null) {
			set(settleQueue(queue.value))
			status.value = copyEnd(queue.value)
		}
	}

	/** Copies the failed pictures again, or those Stop left (IMMICH-008.22). */
	function again(which: 'failed' | 'notCopied') {
		if (queue.value !== null && status.value !== 'running' && status.value !== 'stopping') {
			set(requeue(queue.value, [which]))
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
			status.value = nextItem(stored) === null ? copyEnd(settleQueue(stored)) : 'paused'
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
	const headline = computed(() => (queue.value === null || status.value === null ? '' : copyHeadline(queue.value, status.value)))
	const detail = computed(() => (queue.value === null || status.value === null ? '' : copyDetail(queue.value, status.value)))

	const job: Job = {
		kind: 'immich-copy',
		row: () => (queue.value === null || status.value === null ? null : { title: headline.value, status: status.value, done: progress.value!.settled, total: progress.value!.total, detail: detail.value }),
		resume,
		stop,
		open: () => {
			panelOpen.value = true
		},
		dismiss,
	}

	return { queue, status, panelOpen, progress, headline, detail, job, start, resume, stop, again, dismiss, offerStored, busy: computed(() => status.value === 'running' || status.value === 'stopping') }
}

/** The copy job of the app. */
export type ImmichCopyJob = ReturnType<typeof useImmichCopyJob>
