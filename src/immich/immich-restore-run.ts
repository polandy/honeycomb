// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RestoreResult } from '../logic/immich-remove-queue.ts'
import type { JobStatus } from '../shared/feedback.ts'
import type { RemovalRunContext } from './immich-remove-run.ts'

import { copyEnd } from '../logic/immich-copy-queue.ts'
import { blockAssetIds, REMOVED } from '../logic/immich-remove-queue.ts'
import { answerRestore, failRestore, restoreBlocks, runEnd, startRestore } from '../logic/immich-restore-queue.ts'
import { JOB_STATUS } from '../shared/feedback.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { removalFailure } from './immich-remove-run.ts'

/** The statuses in which no restore starts. */
const UNFINISHED: readonly (JobStatus | null)[] = [JOB_STATUS.RUNNING, JOB_STATUS.STOPPING, JOB_STATUS.PAUSED]

/** What the restore shares with the copy job: the request, the run's queue with its setter, and the job's status. */
export type RestoreRunContext = Omit<RemovalRunContext, 'remove'> & {
	readonly restore: (connectionId: string, assetIds: readonly string[]) => Promise<RestoreResult[]>
}

/** *Restore in Immich* on an ended removal: the removed pictures in blocks back out of Immich's trash (IMMICH-009.22). */
export function useRestoreRun(context: RestoreRunContext) {
	/** Sends block after block until none is left or Stop; a whole restore of a copy run ends it as a copy again. */
	async function drive() {
		const { connectionId, removal } = context.queue.value!
		let run = startRestore(removal!)
		const show = () => context.set({ ...context.queue.value!, removal: run })
		context.status.value = JOB_STATUS.RUNNING
		show()
		for (const block of restoreBlocks(run)) {
			const keys = block.map(({ key }) => key)
			try {
				run = answerRestore(run, keys, await context.restore(connectionId, blockAssetIds(block)))
			} catch (error) {
				logger.warn('A block of the restore in Immich failed', { error })
				run = failRestore(run, keys, removalFailure(error))
			}
			show()
			if (isStopping()) {
				break
			}
		}
		const isBack = context.queue.value!.items.length > 0 && run.items.every(({ state }) => state !== REMOVED)
		if (isBack) {
			context.set({ ...context.queue.value!, removal: null, kept: true, restored: true })
		}
		context.status.value = isBack ? copyEnd(context.queue.value!) : runEnd(run)
	}

	/** Whether Stop was asked while a block was in flight. */
	function isStopping(): boolean {
		return context.status.value === JOB_STATUS.STOPPING
	}

	/** Starts the restore of an ended removal's removed pictures. */
	function restore() {
		const { status, queue } = context
		if (!UNFINISHED.includes(status.value) && queue.value?.removal?.items.some(({ state }) => state === REMOVED)) {
			fireAndLog(drive(), 'Could not restore the photos in Immich')
		}
	}

	return { restore }
}
