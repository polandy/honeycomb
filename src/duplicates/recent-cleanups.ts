// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CleanupRun, RunRestore } from '../logic/cleanup-runs.ts'

import { ref, shallowRef } from 'vue'
import { logger } from '../shared/logger.ts'

/** The calls of *Recent cleanups*: the runs of the log and the restore of one (DUPLICATES-006.18). */
export interface RecentCleanupsApi {
	readonly list: () => Promise<CleanupRun[]>
	readonly restore: (run: string) => Promise<RunRestore>
}

/** How the last *Restore* of a row ended: its counts, or a failed request. */
export type RecentRestore = { readonly run: string, readonly counts: RunRestore } | { readonly run: string, readonly counts: null }

/** *Recent cleanups*: the runs of the cleanup log, with *Restore* after a reload (DUPLICATES-006.18). */
export function useRecentCleanups(api: RecentCleanupsApi) {
	const runs = shallowRef<readonly CleanupRun[]>([])
	const failed = ref(false)
	const restoring = ref<string | null>(null)
	const lastRestore = shallowRef<RecentRestore | null>(null)
	/** Counts the listings, so an older answer is dropped. */
	let listing = 0

	/** Lists the runs again; a failure keeps what is listed and says so. */
	async function reload(): Promise<void> {
		const own = ++listing
		try {
			const next = await api.list()
			if (own === listing) {
				runs.value = next
				failed.value = false
			}
		} catch (error) {
			logger.warn('Listing the recent cleanups failed', { error })
			if (own === listing) {
				failed.value = true
			}
		}
	}

	/** Restores the run's copies still in the trash bin, then lists the runs again. */
	async function restore(run: string): Promise<void> {
		if (restoring.value !== null) {
			return
		}
		restoring.value = run
		try {
			lastRestore.value = { run, counts: await api.restore(run) }
		} catch (error) {
			logger.warn('Restoring a cleanup run failed', { error })
			lastRestore.value = { run, counts: null }
		} finally {
			restoring.value = null
		}
		await reload()
	}

	return { runs, failed, restoring, lastRestore, reload, restore }
}

/** The recent cleanups of the app shell. */
export type RecentCleanups = ReturnType<typeof useRecentCleanups>
