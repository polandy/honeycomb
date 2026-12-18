// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateGroup, DuplicateGroupPage, DuplicateRun } from '../logic/duplicates.ts'
import type { Schedule } from '../logic/long-press.ts'
import type { Job } from '../shared/jobs.ts'
import type { CleanupApi } from './cleanup-job.ts'
import type { FolderPairsApi } from './folder-pairs-run.ts'
import type { PairRuleApi } from './pair-rule-run.ts'
import type { RecentCleanupsApi } from './recent-cleanups.ts'

import { ref, shallowRef } from 'vue'
import { keepAll, keepInstead, keptCopies, toggleCopy } from '../logic/duplicates-choice.ts'
import { runGoesOn } from '../logic/duplicates.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { logger } from '../shared/logger.ts'

/** How often the run is asked for while it runs (DUPLICATES-004). */
const DUPLICATES_POLL_MS = 10_000
/** The groups asked for per request: the server's most, so most libraries need one (DUPLICATES-002.14). */
export const DUPLICATES_PAGE = 500

/** The server calls of the Duplicates page. */
export interface DuplicatesApi {
	readonly groups: (offset: number, limit: number) => Promise<DuplicateGroupPage>
	readonly run: () => Promise<DuplicateRun>
	readonly start: () => Promise<DuplicateRun>
	readonly stop: () => Promise<DuplicateRun>
	readonly dismiss: (id: string) => Promise<void>
	/** The folder pairs of the first view (DUPLICATES-004.13); without them the page lists groups only. */
	readonly folderPairs?: FolderPairsApi
	/** The calls of the pair rule (DUPLICATES-007); without them an opened pair shows no rule. */
	readonly pairRule?: PairRuleApi
	/** The calls of the cleanup; without them nothing can be removed (DUPLICATES-006). */
	readonly cleanup?: CleanupApi
	/** *Recent cleanups* of the run log (DUPLICATES-006.18); without it the page lists none. */
	readonly recentCleanups?: RecentCleanupsApi
}

/** What failed last: loading the run or the groups, starting, stopping. */
export type DuplicatesProblem = 'load' | 'start' | 'stop' | 'dismiss'

/** The library hashing and the groups of the Duplicates page, kept by the app shell so the run shows as a job while the page is closed (DUPLICATES-004). */
export function useDuplicatesRun(api: DuplicatesApi, schedule: Schedule) {
	const run = shallowRef<DuplicateRun | null>(null)
	const groups = shallowRef<readonly DuplicateGroup[]>([])
	const groupsLoaded = ref(false)
	const problem = ref<DuplicatesProblem | null>(null)
	/** The user's keep choice per group id for the open run; never stored (DUPLICATES-005.3). */
	const choices = shallowRef<ReadonlyMap<string, readonly number[]>>(new Map())
	const ended = ref<'done' | 'stopped' | null>(null)
	let cancel: (() => void) | null = null
	/** Counts the listings, so the pages of an older one are dropped. */
	let listing = 0

	/** Takes the run and asks again later while it runs. */
	function take(next: DuplicateRun): boolean {
		const previous = run.value
		run.value = next
		if (previous?.state === 'running' && next.state === 'idle') {
			ended.value ??= 'done'
		}
		cancel?.()
		cancel = runGoesOn(next)
			? schedule(() => fireAndLog(refresh(), 'Asking for the duplicates run failed'), DUPLICATES_POLL_MS)
			: null
		return previous === null || previous.done !== next.done || previous.state !== next.state
	}

	/** Lists the groups again, showing the first page at once and adding the next ones; a failure keeps what is listed. */
	async function loadGroups(): Promise<void> {
		const own = ++listing
		try {
			const first = await api.groups(0, DUPLICATES_PAGE)
			if (own !== listing) {
				return
			}
			groups.value = first.groups
			groupsLoaded.value = true
			let loaded = first.groups.length
			while (loaded < first.total) {
				const next = await api.groups(loaded, DUPLICATES_PAGE)
				if (own !== listing || next.groups.length === 0) {
					return
				}
				const listed = new Set(groups.value.map(({ id }) => id))
				groups.value = [...groups.value, ...next.groups.filter(({ id }) => !listed.has(id))]
				loaded += next.groups.length
			}
		} catch (error) {
			logger.warn('Listing the duplicate groups failed', { error })
			if (own === listing) {
				problem.value = 'load'
			}
		}
	}

	/** Asks for the run and lists the groups again when its count or state changed. */
	async function refresh(): Promise<void> {
		let changed: boolean
		try {
			problem.value = null
			changed = take(await api.run())
		} catch (error) {
			logger.warn('Asking for the duplicates run failed', { error })
			problem.value = 'load'
			return
		}
		if (changed || !groupsLoaded.value) {
			await loadGroups()
		}
	}

	/** Runs `request` and shows its answer as the run. */
	async function act(request: () => Promise<DuplicateRun>, failure: DuplicatesProblem): Promise<void> {
		problem.value = null
		try {
			take(await request())
		} catch (error) {
			logger.warn('A request of the duplicates run failed', { error, failure })
			problem.value = failure
		}
	}

	/** Starts the library hashing. */
	async function start(): Promise<void> {
		ended.value = null
		await act(api.start, 'start')
	}

	/** Stops the library hashing; the next start goes on where it stopped. */
	async function stop(): Promise<void> {
		const wasRunning = runGoesOn(run.value)
		await act(api.stop, 'stop')
		if (wasRunning && problem.value === null) {
			ended.value = 'stopped'
		}
	}

	/** The copies of a group to keep: the choice, else the suggested keeper. */
	const kept = (group: DuplicateGroup): readonly number[] => keptCopies(group, choices.value.get(group.id))

	/** Remembers the kept copies of a group for the open run. */
	function choose(group: DuplicateGroup, next: readonly number[]): void {
		choices.value = new Map(choices.value).set(group.id, next)
	}

	/** Marks the group *Not duplicates* at the server, then drops it from the list. */
	async function dismiss(group: DuplicateGroup): Promise<void> {
		problem.value = null
		try {
			await api.dismiss(group.id)
		} catch (error) {
			logger.warn('Dismissing a duplicate group failed', { error })
			problem.value = 'dismiss'
			return
		}
		groups.value = groups.value.filter((each) => each.id !== group.id)
		const rest = new Map(choices.value)
		rest.delete(group.id)
		choices.value = rest
	}

	const job: Job = {
		kind: 'duplicates',
		row: () => {
			const current = run.value
			const status = runGoesOn(current) ? 'running' : ended.value
			return current === null || status === null ? null : { title: t('honeycomb', 'Duplicates'), status, done: current.done, total: current.total, detail: '', pausable: false }
		},
		stop: () => fireAndLog(stop(), 'Stopping the duplicates run failed'),
		dismiss: () => {
			ended.value = null
		},
	}

	return {
		run,
		groups,
		groupsLoaded,
		choices,
		kept,
		/** Keeps exactly this copy of the group. */
		keepInstead: (group: DuplicateGroup, index: number) => choose(group, keepInstead(index)),
		/** Keeps a removed copy too, or removes a kept one, never the last kept. */
		toggle: (group: DuplicateGroup, index: number) => choose(group, toggleCopy(kept(group), index)),
		/** Keeps every copy of the group. */
		keepAll: (group: DuplicateGroup) => choose(group, keepAll(group)),
		dismiss,
		problem,
		job,
		refresh,
		/** Lists the groups again, e.g. after a cleanup. */
		reload: loadGroups,
		start,
		stop,
		/** Loads the run and the groups as the page opens. */
		open: (): void => fireAndLog(refresh(), 'Loading the duplicates page failed'),
	}
}

/** The Duplicates page of the app shell. */
export type DuplicatesRun = ReturnType<typeof useDuplicatesRun>
