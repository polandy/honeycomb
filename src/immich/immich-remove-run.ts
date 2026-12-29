// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef } from 'vue'
import type { CopyQueue } from '../logic/immich-copy-queue.ts'
import type { RemovalItem, RemovalReason, RemovalResult, RemovalRun } from '../logic/immich-remove-queue.ts'
import type { JobStatus } from '../shared/feedback.ts'

import { computed } from 'vue'
import { answerBlock, blockAssetIds, createRemoval, failBlock, markRemoving, nextBlock, reloadedRemoval, removablePictures, removalEnd, removalProgress, requeueRemoval, settleRemoval, stopRemoval } from '../logic/immich-remove-queue.ts'
import { runEnd } from '../logic/immich-restore-queue.ts'
import { RequestTimeoutError } from '../logic/timed-request.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** After this many blocks in a row without an answer no further block is sent. */
const FAILURES_IN_ROW = 3

/** What the removal shares with the copy job: the request, the run's queue with its setter, and the job's status. */
export interface RemovalRunContext {
	readonly remove: (connectionId: string, assetIds: readonly string[]) => Promise<RemovalResult[]>
	readonly queue: ShallowRef<CopyQueue | null>
	readonly set: (next: CopyQueue) => void
	readonly status: Ref<JobStatus | null>
}

/** The removal stage of the move to Nextcloud: blocks of whole pictures to Immich's trash, Stop between blocks, resumable (IMMICH-009.7, .14). */
export function useRemovalRun(context: RemovalRunContext) {
	/** The removal of the run; only called while one exists. */
	function run(): RemovalRun {
		return context.queue.value!.removal!
	}

	/**
	 *
	 */
	function setRun(next: RemovalRun) {
		context.set({ ...context.queue.value!, removal: next })
	}

	/** Sends block after block until none waits, Stop, or too many failures in a row. */
	async function drive() {
		context.status.value = 'running'
		let failures = 0
		for (let block = nextBlock(run()); block.length > 0; block = nextBlock(run())) {
			const keys = block.map(({ key }) => key)
			setRun(markRemoving(run(), keys))
			try {
				const results = await context.remove(context.queue.value!.connectionId, blockAssetIds(block))
				// The run is read after the answer, so a Stop asked meanwhile holds.
				setRun(answerBlock(run(), keys, results))
				failures = 0
			} catch (error) {
				logger.warn('A block of the removal from Immich failed', { error })
				setRun(failBlock(run(), keys, removalFailure(error)))
				if (++failures >= FAILURES_IN_ROW) {
					setRun(stopRemoval(run()))
				}
			}
		}
		setRun(settleRemoval(run()))
		context.status.value = removalEnd(run())
	}

	/** Starts the removal of the queue's verified pictures, or of the given ones. */
	function start(queue: CopyQueue, pictures?: readonly Omit<RemovalItem, 'state' | 'reason'>[]) {
		context.set({ ...queue, kept: false, restored: false, removal: createRemoval(pictures ?? removablePictures(queue)) })
		fireAndLog(drive(), 'Could not remove the photos from Immich')
	}

	/** Lets the block in flight finish and starts no other; a paused run ends where it is. */
	function stop() {
		if (context.status.value === 'running') {
			context.status.value = 'stopping'
			setRun(stopRemoval(run()))
		}
		if (context.status.value === 'paused') {
			setRun(settleRemoval(run()))
			context.status.value = removalEnd(run())
		}
	}

	/** Sends again the pictures that stayed, or those Stop left (IMMICH-009.15). */
	function again(which: 'kept' | 'notRemoved') {
		if ((context.queue.value?.removal ?? null) !== null && context.status.value !== 'running' && context.status.value !== 'stopping') {
			setRun(requeueRemoval(run(), [which]))
			fireAndLog(drive(), 'Could not remove the photos from Immich')
		}
	}

	/** The status of a removal a reload found: paused while blocks wait, else how it ended (IMMICH-009.14). */
	function reloaded(stored: RemovalRun): JobStatus {
		const removal = reloadedRemoval(stored)
		setRun(removal)
		return nextBlock(removal).length > 0 ? 'paused' : runEnd(settleRemoval(removal))
	}

	const progress = computed(() => (context.queue.value?.removal ? removalProgress(context.queue.value.removal) : null))

	return { drive, start, stop, again, reloaded, progress }
}

/** Why a block failed: no answer in time, or another failure. */
export function removalFailure(error: unknown): RemovalReason {
	return error instanceof RequestTimeoutError ? 'noAnswer' : 'failed'
}
