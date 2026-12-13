// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RestoreResponseFile } from '../api/rejects.ts'
import type { DuplicateRemoval, DuplicateTrashAnswer, DuplicateTrashGroup, GroupResult } from '../logic/duplicates-cleanup.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job } from '../shared/jobs.ts'
import type { KeeperMergeApi } from './keeper-merge.ts'

import { computed, ref, shallowRef } from 'vue'
import { errorCodeOf, isOriginalsProtected } from '../api/core.ts'
import { TRASH_BIN_DISABLED } from '../api/files.ts'
import { cleanupReport, groupResultOf, trashRequestOf } from '../logic/duplicates-cleanup.ts'
import { keeperMerge, mergeIsEmpty } from '../logic/duplicates-merge.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { writeKeeperMerge } from './keeper-merge.ts'

/** The server calls of a cleanup: the merge writes, the trash with the keeper check, the restore. */
export interface CleanupApi {
	readonly merge: KeeperMergeApi
	readonly trash: (groups: readonly DuplicateTrashGroup[]) => Promise<DuplicateTrashAnswer[][][]>
	readonly restore: (pictures: readonly (readonly number[])[]) => Promise<RestoreResponseFile[][]>
}

/** Where a cleanup is: going, asked to stop, ended, or putting its copies back. */
export type CleanupPhase = RunState | 'restoring' | 'restored'

/** Why a run ended early or a restore failed. */
export type CleanupProblem = 'protected' | 'trashBinOff' | 'unreachable' | 'restore'

const RESTORED = 'restored'

/** The cleanup of duplicate groups as a background job: per group the merge into the keeper, then its copies to the trash bin; a report, *Restore* and *Try again* at the end (DUPLICATES-006). */
export function useDuplicatesCleanup(api: CleanupApi, writeFlagsToXmp: () => boolean, ended: () => void) {
	const phase = ref<CleanupPhase | null>(null)
	const total = ref(0)
	const results = shallowRef<readonly GroupResult[]>([])
	const problem = ref<CleanupProblem | null>(null)
	const restored = ref(0)
	let stopAsked = false

	const report = computed(() => cleanupReport(results.value))
	const going = computed(() => phase.value === 'running' || phase.value === 'stopping' || phase.value === 'restoring')

	/** Writes the merge, then trashes the copies of one group; an error the run cannot go on after is thrown. */
	async function cleanGroup(removal: DuplicateRemoval): Promise<GroupResult> {
		const merge = keeperMerge(removal.group, removal.keeper)
		if (!mergeIsEmpty(merge)) {
			try {
				await writeKeeperMerge(api.merge, removal.group.copies[removal.keeper]!, merge, writeFlagsToXmp())
			} catch (error) {
				logger.warn('Merging into the keeper failed, so its group keeps its copies', { error, group: removal.group.id })
				return { removal, outcome: 'mergeFailed', copies: 0, bytes: 0, trashed: [] }
			}
		}
		const [answer] = await api.trash([trashRequestOf(removal)])
		return groupResultOf(removal, answer!)
	}

	/** Why the trash request failed, as the run's problem. */
	function problemOf(error: unknown): CleanupProblem {
		if (isOriginalsProtected(error)) {
			return 'protected'
		}
		return errorCodeOf(error) === TRASH_BIN_DISABLED ? 'trashBinOff' : 'unreachable'
	}

	/** Cleans the groups one after the other; Stop ends it between groups, never inside one. */
	async function start(removals: readonly DuplicateRemoval[]): Promise<void> {
		if (going.value || removals.length === 0) {
			return
		}
		phase.value = 'running'
		total.value = removals.length
		results.value = []
		problem.value = null
		restored.value = 0
		stopAsked = false
		for (const removal of removals) {
			if (stopAsked) {
				break
			}
			try {
				results.value = [...results.value, await cleanGroup(removal)]
			} catch (error) {
				logger.warn('Moving duplicate copies to the trash bin failed', { error })
				problem.value = problemOf(error)
				break
			}
		}
		const skipped = report.value.skipped.length > 0
		phase.value = problem.value !== null ? 'failed' : stopAsked ? 'stopped' : skipped ? 'partial' : 'done'
		ended()
	}

	/** Puts every copy the run moved back from the trash bin. */
	async function restore(): Promise<void> {
		const pictures = report.value.restorable
		if (going.value || pictures.length === 0) {
			return
		}
		phase.value = 'restoring'
		try {
			const answer = await api.restore(pictures)
			restored.value = answer.filter((files) => files.every((file) => file.result === RESTORED)).length
			problem.value = null
			phase.value = 'restored'
		} catch (error) {
			logger.warn('Restoring the duplicate copies failed', { error })
			problem.value = 'restore'
			phase.value = 'failed'
		}
		ended()
	}

	/** Runs the groups again whose merge or move failed; a changed group needs a new scan. */
	async function retry(): Promise<void> {
		await start(report.value.skipped.filter((result) => result.outcome === 'mergeFailed' || result.outcome === 'failed').map((result) => result.removal))
	}

	/** Asks the run to stop after the group in hand. */
	function stop(): void {
		if (phase.value === 'running') {
			stopAsked = true
			phase.value = 'stopping'
		}
	}

	/** Forgets an ended run. */
	function dismiss(): void {
		if (!going.value) {
			phase.value = null
			results.value = []
			problem.value = null
		}
	}

	const job: Job = {
		kind: 'duplicates-cleanup',
		row: () => {
			const current = phase.value
			if (current === null || current === 'restoring' || current === 'restored') {
				return null
			}
			return { title: t('honeycomb', 'Cleaning up duplicates'), status: current, done: results.value.length, total: total.value, detail: '', pausable: false }
		},
		stop,
		dismiss,
	}

	return {
		phase,
		total,
		results,
		report,
		problem,
		restored,
		going,
		job,
		start: (removals: readonly DuplicateRemoval[]) => fireAndLog(start(removals), 'The duplicates cleanup failed'),
		run: start,
		restore,
		retry,
		stop,
		dismiss,
	}
}

/** The cleanup of the app shell. */
export type DuplicatesCleanup = ReturnType<typeof useDuplicatesCleanup>
