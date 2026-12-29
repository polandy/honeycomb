// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { inChunks } from './request-chunks.ts'
import { RequestTimeoutError } from './timed-request.ts'

/** Into how many pieces a pack that timed out is cut. */
const PIECES = 4
/** The fewest files a pack is cut into, but for the last piece, which takes the rest; a pack this small is not cut, so a save of a few sidecars waits for one time-out only. */
const SMALLEST_PIECE = 32
/** After how many time-outs in a row the server counts as not answering. */
const TIMEOUTS_IN_A_ROW = 4

/** The answer of each item by its place in the packs' order, `undefined` for one without, and the errors that left them so. */
export interface PackAnswers<A> {
	readonly answers: (A | undefined)[]
	readonly errors: { readonly files: number, readonly error: unknown }[]
}

/** The time-outs in a row so far and the latest failure; one lookup keeps it over all its rounds. */
export interface TimeoutStreak {
	count: number
	error: unknown
}

/** Sends the packs one after another; one that times out is sent again in smaller pieces, and a failed one leaves the others' answers; no more is sent after `TIMEOUTS_IN_A_ROW` (XMP-003.66). */
export async function askInPieces<T, A>(packs: readonly (readonly T[])[], send: (pack: readonly T[]) => Promise<readonly A[]>, streak: TimeoutStreak): Promise<PackAnswers<A>> {
	const answers: (A | undefined)[] = []
	const errors: { files: number, error: unknown }[] = []
	const waiting = [...packs]
	for (let items = waiting.shift(); items !== undefined; items = waiting.shift()) {
		if (streak.count === TIMEOUTS_IN_A_ROW) {
			errors.push({ files: items.length, error: streak.error })
			answers.push(...items.map(() => undefined))
			continue
		}
		try {
			answers.push(...await send(items))
			streak.count = 0
		} catch (error) {
			const timedOut = error instanceof RequestTimeoutError
			streak.count = timedOut ? streak.count + 1 : 0
			streak.error = error
			if (timedOut && items.length > SMALLEST_PIECE) {
				waiting.unshift(...inChunks(items, Math.max(SMALLEST_PIECE, Math.ceil(items.length / PIECES))))
			} else {
				errors.push({ files: items.length, error })
				answers.push(...items.map(() => undefined))
			}
		}
	}
	return { answers, errors }
}
