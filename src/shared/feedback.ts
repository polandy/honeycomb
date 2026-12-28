// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Up to this, a local action needs no feedback beyond its result (feedback concept, F0). */
export const INSTANT_LIMIT_MS = 100

/** Past this, an action shows progress instead of a busy trigger (F2). */
export const PROGRESS_LIMIT_MS = 2000

/** Past this, a run is a job of its own (F3). */
export const BACKGROUND_LIMIT_MS = 30_000

/** A run that has had no answer for this long says it is still working (DELETE-002.47). */
export const STALL_MS = 10_000

/** A run names the time left only from this many answered items on (DELETE-002.45). */
export const ETA_MIN_ITEMS = 30

/** From this many items an action shows progress. */
export const PROGRESS_MIN_ITEMS = 20

/** From this many requests an action shows progress. */
export const PROGRESS_MIN_REQUESTS = 2

/** The status region announces a run each time it passes this share of its total. */
export const ANNOUNCE_STEP_PERCENT = 25

/** The level of feedback an action gets (APP-005.1). */
export type FeedbackLevel = 'instant' | 'busy' | 'progress' | 'job' | 'ambient'

/** The four ways a run ends (APP-005.4). */
export type RunEnd = 'done' | 'partial' | 'stopped' | 'failed'

/** Where a run is: going, asked to stop, or ended. */
export type RunState = 'running' | 'stopping' | RunEnd

/** Where a job is; a job can also pause. */
export type JobStatus = RunState | 'pausing' | 'paused'

/** The names of the states a run or a job is in. */
export const JOB_STATUS = { RUNNING: 'running', STOPPING: 'stopping', DONE: 'done', PARTIAL: 'partial', STOPPED: 'stopped', FAILED: 'failed', PAUSING: 'pausing', PAUSED: 'paused' } as const satisfies Record<string, JobStatus>

/** What an action is, the input of its level: where it runs, its expected time, items and requests. */
export interface ActionShape {
	readonly local: boolean
	readonly expectedMs: number
	readonly items: number
	readonly requests: number
	readonly ownPage?: boolean
	readonly ambient?: boolean
}

/** The feedback level of an action, from what it is, never from a measured delay (APP-005.1). */
export function feedbackLevel(action: ActionShape): FeedbackLevel {
	if (action.ambient === true) {
		return 'ambient'
	}
	if (action.ownPage === true || action.expectedMs > BACKGROUND_LIMIT_MS) {
		return 'job'
	}
	if (action.expectedMs > PROGRESS_LIMIT_MS || action.items >= PROGRESS_MIN_ITEMS || action.requests >= PROGRESS_MIN_REQUESTS) {
		return 'progress'
	}
	return action.local && action.requests === 0 && action.expectedMs <= INSTANT_LIMIT_MS ? 'instant' : 'busy'
}

/** How many announcement steps of a run are reached, 0 to 4; 0 without a total (APP-005.6). */
export function announcedStep(done: number, total: number): number {
	if (total <= 0) {
		return 0
	}
	const last = 100 / ANNOUNCE_STEP_PERCENT
	return Math.min(last, Math.floor((done * 100) / (total * ANNOUNCE_STEP_PERCENT)))
}

/** Whether a run state is one of the four ends. */
export function isRunEnd(state: RunState): state is RunEnd {
	return state === 'done' || state === 'partial' || state === 'stopped' || state === 'failed'
}
