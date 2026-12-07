// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RunEnd } from '../shared/feedback.ts'

import { ETA_MIN_ITEMS, STALL_MS } from '../shared/feedback.ts'

/** How many of the photos just moved the run view names. */
const RECENT_LIMIT = 5

/** Where a trash run is: checking the photos, counting, asked to stop, or ended. */
export type TrashPhase = 'preparing' | 'counting' | 'stopping' | RunEnd

/** What a trash run shows, from the press of the confirm button to its end. */
export interface TrashRun {
	readonly phase: TrashPhase
	readonly total: number
	readonly done: number
	readonly files: number
	readonly bytes: number
	readonly startedAt: number
	readonly elapsedMs: number
	readonly etaMs: number | null
	readonly recent: readonly string[]
	readonly current: string | null
	readonly answeredAt: number
}

/** What one answered request moved. */
export interface TrashAnswer {
	readonly photos: number
	readonly files: number
	readonly bytes: number
	readonly names: readonly string[]
	readonly next: string | null
}

/** The run in the frame of the press: preparing, with 0 of the total counted. */
export function startRun(total: number, now: number): TrashRun {
	return { phase: 'preparing', total, done: 0, files: 0, bytes: 0, startedAt: now, elapsedMs: 0, etaMs: null, recent: [], current: null, answeredAt: now }
}

/** The run once the check passed, with the total of photos that passed it. */
export function begin(run: TrashRun, total: number): TrashRun {
	return { ...run, phase: 'counting', total }
}

/** The run after one answer: counts, the photos just moved, elapsed time and, from 30 photos on, the time left. */
export function trashAnswered(run: TrashRun, answer: TrashAnswer, now: number): TrashRun {
	const done = run.done + answer.photos
	const elapsedMs = now - run.startedAt
	return {
		...run,
		done,
		files: run.files + answer.files,
		bytes: run.bytes + answer.bytes,
		elapsedMs,
		etaMs: done >= ETA_MIN_ITEMS ? Math.round(elapsedMs / done * Math.max(run.total - done, 0)) : null,
		recent: [...[...answer.names].reverse(), ...run.recent].slice(0, RECENT_LIMIT),
		current: answer.next,
		answeredAt: now,
	}
}

/** Whether a going run has had no answer for 10 s. */
export function isStalled(run: TrashRun, now: number): boolean {
	return (run.phase === 'counting' || run.phase === 'stopping') && now - run.answeredAt >= STALL_MS
}

/** The run asked to stop after the request in flight; an ended run stays as it is. */
export function askStop(run: TrashRun): TrashRun {
	return run.phase === 'preparing' || run.phase === 'counting' ? { ...run, phase: 'stopping' } : run
}

/** Whether the run was asked to stop. */
export function stopRequested(run: TrashRun): boolean {
	return run.phase === 'stopping'
}

/** The run in one of its four ends, with the elapsed time at the end. */
export function finishRun(run: TrashRun, end: RunEnd, now: number): TrashRun {
	return { ...run, phase: end, elapsedMs: now - run.startedAt, current: null }
}
