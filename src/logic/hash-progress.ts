// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where a hashable picture's visual hash stands (SERIES-003.16). */
export type HashState = 'hashed' | 'pending' | 'failed'

/** How far the visual hashes of the hashable pictures are: still running, done with failures, or done. */
export interface HashProgress {
	readonly phase: 'running' | 'failed' | 'done'
	readonly hashed: number
	readonly failed: number
	readonly total: number
}

/** The progress of hash states counted already; a failed save counts once none is pending (SERIES-003.18–.20). */
export function hashProgressOf({ hashed, failed, total }: Pick<HashProgress, 'hashed' | 'failed' | 'total'>, saveFailed: boolean): HashProgress {
	const pending = total - hashed - failed
	const phase = pending > 0 ? 'running' : failed > 0 || saveFailed ? 'failed' : 'done'
	return { phase, hashed, failed, total }
}

/** The progress of the given hash states. */
export function hashProgress(states: readonly HashState[], saveFailed: boolean): HashProgress {
	const count = (state: HashState) => states.filter((each) => each === state).length
	return hashProgressOf({ hashed: count('hashed'), failed: count('failed'), total: states.length }, saveFailed)
}

/** How many percent of the hashable pictures are hashed, rounded down to a step of 10 %, for screen readers (SERIES-003.24). */
export function progressStep({ hashed, total }: HashProgress): number {
	return total === 0 ? 100 : Math.floor(hashed * 10 / total) * 10
}
