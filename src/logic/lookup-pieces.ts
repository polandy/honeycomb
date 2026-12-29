// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { inChunks } from './request-chunks.ts'
import { RequestTimeoutError } from './timed-request.ts'

/** Into how many pieces a pack that timed out is cut. */
const PIECES = 4
/** How often a pack is cut again, so 500 files end in pieces of 32. */
const CUTS = 2
/** After how many time-outs in a row the server counts as not answering. */
const TIMEOUTS_IN_A_ROW = 4

/** The answer of each item by its place in the packs' order, `undefined` for one without, and the errors that left them so. */
export interface PackAnswers<A> {
	readonly answers: (A | undefined)[]
	readonly errors: { readonly files: number, readonly error: unknown }[]
}

/** Sends the packs one after another; one that times out is sent again in smaller pieces, and a failed one leaves the others' answers; no more is sent after `TIMEOUTS_IN_A_ROW` (XMP-003.66). */
export async function askInPieces<T, A>(packs: readonly (readonly T[])[], send: (pack: readonly T[]) => Promise<readonly A[]>): Promise<PackAnswers<A>> {
	const answers: (A | undefined)[] = []
	const errors: { files: number, error: unknown }[] = []
	const waiting = packs.map((items) => ({ items, cuts: 0 }))
	let timeouts = 0
	let lastTimeout: unknown = null
	for (let pack = waiting.shift(); pack !== undefined; pack = waiting.shift()) {
		const { items, cuts } = pack
		if (timeouts === TIMEOUTS_IN_A_ROW) {
			errors.push({ files: items.length, error: lastTimeout })
			answers.push(...items.map(() => undefined))
			continue
		}
		try {
			answers.push(...await send(items))
			timeouts = 0
		} catch (error) {
			const timedOut = error instanceof RequestTimeoutError
			if (timedOut) {
				timeouts++
				lastTimeout = error
			}
			if (timedOut && cuts < CUTS && items.length > 1) {
				waiting.unshift(...inChunks(items, Math.ceil(items.length / PIECES)).map((piece) => ({ items: piece, cuts: cuts + 1 })))
			} else {
				errors.push({ files: items.length, error })
				answers.push(...items.map(() => undefined))
			}
		}
	}
	return { answers, errors }
}
