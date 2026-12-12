// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../logic/server-hash-runs.ts'

import { ref, shallowRef } from 'vue'
import { runsGoOn, SERVER_RUNS_POLL_MS } from '../logic/server-hash-runs.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** The requests of the server runs card. */
export interface ServerRunsApi {
	readonly list: () => Promise<ServerHashRun[]>
	readonly queue: (paths: readonly string[]) => Promise<ServerHashRun[]>
}

/** Calls `fire` after `ms` milliseconds; the answer cancels it. */
export type Schedule = (fire: () => void, ms: number) => () => void

/** A schedule on the browser's timers. */
export const browserSchedule: Schedule = (fire, ms) => {
	const id = window.setTimeout(fire, ms)
	return () => window.clearTimeout(id)
}

/** The user's server hash runs, asked for again every SERVER_RUNS_POLL_MS while one waits or runs (SERIES-011.14). */
export function useServerHashRuns(api: ServerRunsApi, schedule: Schedule) {
	const runs = shallowRef<readonly ServerHashRun[]>([])
	const problem = ref<'load' | 'queue' | null>(null)
	let cancel: (() => void) | null = null
	let active = false

	/** Takes the answer and asks again later while a run goes on; a failed load keeps the rows. */
	async function settle(request: Promise<ServerHashRun[]>, failure: 'load' | 'queue' = 'load'): Promise<void> {
		cancel?.()
		cancel = null
		try {
			runs.value = await request
			problem.value = null
		} catch (error) {
			logger.warn('A request of the server hash runs failed', { error })
			problem.value = failure
		}
		if (active && runsGoOn(runs.value)) {
			cancel = schedule(() => {
				fireAndLog(settle(api.list()), 'Asking for the server hash runs failed')
			}, SERVER_RUNS_POLL_MS)
		}
	}

	return {
		runs,
		problem,
		/** Starts asking, as the card shows. */
		start: (): Promise<void> => {
			active = true
			return settle(api.list())
		},
		/** Stops asking, as the card goes. */
		stop: (): void => {
			active = false
			cancel?.()
			cancel = null
		},
		/** Queues the folders' runs and shows the answer. */
		queue: (paths: readonly string[]): Promise<void> => settle(api.queue(paths), 'queue'),
	}
}
