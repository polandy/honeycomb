// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schedule } from '../logic/long-press.ts'
import type { ServerHashRun } from '../logic/server-hash-runs.ts'

import { ref } from 'vue'
import { runsGoOn, SERVER_RUNS_POLL_MS } from '../logic/server-hash-runs.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'

/** The most folders one queue request takes (SERIES-011.11). */
const MOST_FOLDERS = 20

/** Where *Compare them* stands (LOUPE-005.26). */
export const COMPARE_PHASE = { IDLE: 'idle', QUEUING: 'queuing', RUNNING: 'running', FAILED: 'failed' } as const

/** One of the phases of *Compare them*. */
export type ComparePhase = typeof COMPARE_PHASE[keyof typeof COMPARE_PHASE]

/** What the group view's *Compare them* needs from outside. */
export interface CompareDeps {
	readonly queue: (paths: readonly string[]) => Promise<readonly ServerHashRun[]>
	readonly list: () => Promise<readonly ServerHashRun[]>
	readonly schedule: Schedule
	/** Looks the group up again once the runs are over. */
	readonly refresh: () => void
}

/** Queues the server hash run of the folders and asks for the runs until they are over, then refreshes the group (LOUPE-005.26, .27). */
export function useLookalikeCompare(deps: CompareDeps) {
	const phase = ref<ComparePhase>(COMPARE_PHASE.IDLE)
	let cancel: (() => void) | null = null
	let folders: ReadonlySet<string> = new Set()

	/** Asks for the runs again after the poll time. */
	function poll(): void {
		cancel = deps.schedule(() => fireAndLog(check(), 'check the server hash runs'), SERVER_RUNS_POLL_MS)
	}

	/** Refreshes the group when none of the queued folders waits or runs any more; a failed request asks again. */
	async function check(): Promise<void> {
		cancel = null
		try {
			const runs = (await deps.list()).filter((run) => folders.has(run.path))
			if (runsGoOn(runs)) {
				poll()
				return
			}
		} catch (error) {
			logger.error('read the server hash runs', { error })
			poll()
			return
		}
		phase.value = COMPARE_PHASE.IDLE
		deps.refresh()
	}

	return {
		phase,
		/** Queues the run of each folder, 20 to a request. */
		async start(paths: readonly string[]): Promise<void> {
			if (phase.value === COMPARE_PHASE.QUEUING || phase.value === COMPARE_PHASE.RUNNING) {
				return
			}
			phase.value = COMPARE_PHASE.QUEUING
			try {
				for (let at = 0; at < paths.length; at += MOST_FOLDERS) {
					await deps.queue(paths.slice(at, at + MOST_FOLDERS))
				}
			} catch (error) {
				logger.error('queue the server hash run', { error })
				phase.value = COMPARE_PHASE.FAILED
				return
			}
			folders = new Set(paths)
			phase.value = COMPARE_PHASE.RUNNING
			poll()
		},
		/** Stops asking, as the loupe closes. */
		stop(): void {
			cancel?.()
			cancel = null
			phase.value = COMPARE_PHASE.IDLE
		},
	}
}
