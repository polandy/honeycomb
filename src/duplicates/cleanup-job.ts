// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateTrashPage } from '../api/duplicates.ts'
import type { RunRestore } from '../logic/cleanup-runs.ts'
import type { DuplicateRemoval, DuplicateTrashGroup, GroupResult } from '../logic/duplicates-cleanup.ts'
import type { KeeperMerge } from '../logic/duplicates-merge.ts'
import type { RunState } from '../shared/feedback.ts'
import type { Job } from '../shared/jobs.ts'
import type { EmptyFoldersApi } from './empty-folders.ts'
import type { KeeperMergeApi } from './keeper-merge.ts'

import { computed, ref, shallowRef } from 'vue'
import { errorCodeOf, errorReasonOf, isOriginalsProtected } from '../api/core.ts'
import { TRASH_BIN_DISABLED } from '../api/files.ts'
import { CLEANUP_LOCKED, CLEANUP_RESTORED, cleanupReport, groupResultOf, trashRequestOf } from '../logic/duplicates-cleanup.ts'
import { keeperMerge, mergeIsEmpty } from '../logic/duplicates-merge.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'
import { useEmptyFolders } from './empty-folders.ts'
import { MergeFailedError, readGroups, writeKeeperMerge } from './keeper-merge.ts'

/** The server calls of a cleanup: the merge writes, the trash with the keeper check and the run log, the run's restore and its empty folders. */
export interface CleanupApi extends EmptyFoldersApi {
	readonly merge: KeeperMergeApi
	readonly trash: (groups: readonly DuplicateTrashGroup[], run: string | null) => Promise<DuplicateTrashPage>
	readonly restore: (run: string) => Promise<RunRestore>
}

/** The merge of each removal from what the files hold now, null where they cannot be read; it ends early once `wanted` answers false. */
export type ReadMerges = (removals: readonly DuplicateRemoval[], wanted: () => boolean) => Promise<(KeeperMerge | null)[]>

/** The groups whose metadata one step of the confirmation reads. */
const READ_GROUPS = 100

/** Where a cleanup is: going, asked to stop, ended, or putting its copies back. */
export type CleanupPhase = RunState | 'restoring' | typeof CLEANUP_RESTORED

/** Why a run ended early or a restore failed. */
export type CleanupProblem = 'protected' | typeof CLEANUP_LOCKED | 'trashBinOff' | 'unreachable' | 'restore'

/** The cleanup of duplicate groups as a background job: per group the merge into the keeper, then its copies to the trash bin; a report, *Restore* and *Try again* at the end (DUPLICATES-006). */
export function useDuplicatesCleanup(api: CleanupApi, writeFlagsToXmp: () => boolean, ended: () => void) {
	const phase = ref<CleanupPhase | null>(null)
	const total = ref(0)
	const results = shallowRef<readonly GroupResult[]>([])
	const problem = ref<CleanupProblem | null>(null)
	const restored = shallowRef<RunRestore | null>(null)
	/** The key of the run log, from the first group the trash bin got (ADR 0122). */
	const runKey = ref<string | null>(null)
	const emptyFolders = useEmptyFolders(api)
	let stopAsked = false

	const report = computed(() => cleanupReport(results.value))
	const going = computed(() => phase.value === 'running' || phase.value === 'stopping' || phase.value === 'restoring')

	/** What the merges of the removals would write, read now, for the confirmation (DUPLICATES-006.22). */
	const readMerges: ReadMerges = async (removals, wanted) => {
		const merges: (KeeperMerge | null)[] = []
		for (let from = 0; from < removals.length && wanted(); from += READ_GROUPS) {
			const part = removals.slice(from, from + READ_GROUPS)
			try {
				const groups = await readGroups(api.merge, part.map((removal) => removal.group))
				merges.push(...groups.map((group, index) => (group === null ? null : keeperMerge(group, part[index]!.keeper))))
			} catch (error) {
				logger.warn('Reading the metadata of duplicate groups failed', { error })
				merges.push(...part.map(() => null))
			}
		}
		return merges
	}

	/** Reads what every copy holds and writes the merge into the keeper; throws when a file cannot be read or written. */
	async function mergeGroup({ group, keeper }: DuplicateRemoval): Promise<void> {
		const [read] = await readGroups(api.merge, [group])
		if (!read) {
			throw new MergeFailedError(`The metadata of the group ${group.id} could not be read`)
		}
		const merge = keeperMerge(read, keeper)
		if (!mergeIsEmpty(merge)) {
			await writeKeeperMerge(api.merge, read.copies[keeper]!, merge, writeFlagsToXmp())
		}
	}

	/** Writes the merge, then trashes the copies of one group; an error the run cannot go on after is thrown. */
	async function cleanGroup(removal: DuplicateRemoval): Promise<GroupResult> {
		try {
			await mergeGroup(removal)
		} catch (error) {
			logger.warn('Merging into the keeper failed, so its group keeps its copies', { error, group: removal.group.id })
			return { removal, outcome: 'mergeFailed', copies: 0, bytes: 0, trashed: [], failed: [] }
		}
		const page = await api.trash([trashRequestOf(removal)], runKey.value)
		runKey.value = page.run ?? runKey.value
		return groupResultOf(removal, page.groups[0]!)
	}

	/** Why the trash request failed, as the run's problem. */
	function problemOf(error: unknown): CleanupProblem {
		if (isOriginalsProtected(error)) {
			return 'protected'
		}
		if (errorReasonOf(error) === CLEANUP_LOCKED) {
			return CLEANUP_LOCKED
		}
		return errorCodeOf(error) === TRASH_BIN_DISABLED ? 'trashBinOff' : 'unreachable'
	}

	/** Cleans the groups one after the other under the run key `run`, a new one when null; Stop ends it between groups, never inside one. */
	async function start(removals: readonly DuplicateRemoval[], run: string | null = null): Promise<void> {
		if (going.value || removals.length === 0) {
			return
		}
		phase.value = 'running'
		total.value = removals.length
		results.value = []
		problem.value = null
		restored.value = null
		runKey.value = run
		stopAsked = false
		emptyFolders.clear()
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
		await emptyFolders.load(runKey.value)
		ended()
	}

	/** Puts back every copy of the run still in the trash bin, through the run log. */
	async function restore(): Promise<void> {
		const run = runKey.value
		if (going.value || run === null) {
			return
		}
		phase.value = 'restoring'
		try {
			restored.value = await api.restore(run)
			problem.value = null
			phase.value = CLEANUP_RESTORED
			emptyFolders.clear()
		} catch (error) {
			logger.warn('Restoring the duplicate copies failed', { error })
			problem.value = 'restore'
			phase.value = 'failed'
		}
		ended()
	}

	/** Runs the groups again whose merge or move failed; a changed group needs a new scan. */
	async function retry(): Promise<void> {
		await start(report.value.skipped.filter((result) => result.outcome === 'mergeFailed' || result.outcome === 'failed').map((result) => result.removal), runKey.value)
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
			emptyFolders.clear()
		}
	}

	const job: Job = {
		kind: 'duplicates-cleanup',
		row: () => {
			const current = phase.value
			if (current === null || current === 'restoring' || current === CLEANUP_RESTORED) {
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
		runKey,
		emptyFolders,
		going,
		job,
		start: (removals: readonly DuplicateRemoval[]) => fireAndLog(start(removals), 'The duplicates cleanup failed'),
		run: start,
		readMerges,
		restore,
		retry,
		stop,
		dismiss,
	}
}

/** The cleanup of the app shell. */
export type DuplicatesCleanup = ReturnType<typeof useDuplicatesCleanup>
