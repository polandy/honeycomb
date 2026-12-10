// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Side } from './compare-pair.ts'
import type { Flag } from './decision.ts'

import { otherSide } from './compare-pair.ts'

/** The two pictures shown, A first, and the candidates waiting in series order. */
export interface Candidates<T> {
	readonly pair: readonly [T, T]
	readonly queue: readonly T[]
}

/** A candidate that took a side. */
export interface Slid<T> {
	readonly side: Side
	readonly picture: T
}

/** What a winner-mode step does: the new candidates, the other photo a pick rejects, the candidate that slid in. */
export interface WinnerStep<T> {
	readonly candidates: Candidates<T>
	readonly rejected: T | null
	readonly slid: Slid<T> | null
}

/** The next candidate on a side, or the candidates as they are when none is left. */
function slideIn<T>(candidates: Candidates<T>, side: Side): Omit<WinnerStep<T>, 'rejected'> {
	const [picture, ...queue] = candidates.queue
	if (picture === undefined) {
		return { candidates, slid: null }
	}
	const pair: [T, T] = [candidates.pair[0], candidates.pair[1]]
	pair[side] = picture
	return { candidates: { pair, queue }, slid: { side, picture } }
}

/** Winner mode: a pick keeps the photo and rejects the other if undecided, a reject sends the photo away; the next candidate takes the freed side. */
export function winnerDecision<T>(candidates: Candidates<T>, side: Side, flag: Flag, undecided: (picture: T) => boolean): WinnerStep<T> {
	if (flag === 'unflagged') {
		return { candidates, rejected: null, slid: null }
	}
	if (flag === 'rejected') {
		return { ...slideIn(candidates, side), rejected: null }
	}
	const other = otherSide(side)
	const loser = candidates.pair[other]
	return { ...slideIn(candidates, other), rejected: undecided(loser) ? loser : null }
}

/** Next candidate: replaces the photo on a side without deciding; null when none is left. */
export function skipCandidate<T>(candidates: Candidates<T>, side: Side): WinnerStep<T> | null {
	const step = slideIn(candidates, side)
	return step.slid === null ? null : { ...step, rejected: null }
}

/** Two pictures with the earlier capture as A; one without a capture time goes last, a tie keeps the order. */
export function orderedPair<T>(first: T, second: T, captureTime: (picture: T) => number | null): readonly [T, T] {
	const firstTime = captureTime(first)
	const secondTime = captureTime(second)
	const secondEarlier = secondTime !== null && (firstTime === null || secondTime < firstTime)
	return secondEarlier ? [second, first] : [first, second]
}

/** The given two shown and the rest of the series queued in its order. */
export function seriesCandidates<T>(members: readonly T[], a: T, b: T): Candidates<T> {
	return { pair: [a, b], queue: members.filter((member) => member !== a && member !== b) }
}

/** A and B exchanged, the queue kept. */
export function swapCandidates<T>(candidates: Candidates<T>): Candidates<T> {
	return { pair: [candidates.pair[1], candidates.pair[0]], queue: candidates.queue }
}
