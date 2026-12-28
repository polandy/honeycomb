// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JobRow, StripJob } from '../shared/jobs.ts'

/** Where a job over a selection is. */
export const RUN_PHASE = { RUNNING: 'running', STOPPING: 'stopping', DONE: 'done', PARTIAL: 'partial', STOPPED: 'stopped', FAILED: 'failed' } as const
export type RunPhase = typeof RUN_PHASE[keyof typeof RUN_PHASE]

/** How the strip and the navigation show each phase. */
export const RUN_LOOKS = {
	running: { tone: 'running', status: 'running' },
	stopping: { tone: 'running', status: 'stopping' },
	done: { tone: 'ok', status: 'done' },
	partial: { tone: 'warn', status: 'partial' },
	stopped: { tone: 'stopped', status: 'stopped' },
	failed: { tone: 'error', status: 'failed' },
} as const satisfies Record<RunPhase, { readonly tone: StripJob['tone']['value'], readonly status: JobRow['status'] }>

/** The actions of the panel; `restore` is *Undo*. */
export const RUN_ACTIONS = { STOP: 'stop', HIDE: 'hide', UNDO: 'restore', RETRY: 'retry', CLOSE: 'close' } as const

/** How an export of several photos ended: all written, some, none, or stopped before the last one. */
export function exportEnd({ written, total }: { readonly written: number, readonly total: number }, isStopped: boolean): RunPhase {
	if (isStopped) {
		return RUN_PHASE.STOPPED
	}
	return written === total ? RUN_PHASE.DONE : written === 0 ? RUN_PHASE.FAILED : RUN_PHASE.PARTIAL
}
