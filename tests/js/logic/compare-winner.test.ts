// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Candidates } from '../../../src/logic/compare-winner.ts'

import { describe, expect, it } from 'vitest'
import { orderedPair, seriesCandidates, skipCandidate, swapCandidates, winnerDecision } from '../../../src/logic/compare-winner.ts'

const SERIES: Candidates<string> = { pair: ['a', 'b'], queue: ['c', 'd', 'e'] }
const undecided = (picture: string) => picture !== 'decided'

describe('winnerDecision', () => {
	// spec: SERIES-010.5
	it('keeps a picked photo, rejects the undecided other and slides the next candidate in on its side', () => {
		expect(winnerDecision(SERIES, 0, 'picked', undecided)).toEqual({
			candidates: { pair: ['a', 'c'], queue: ['d', 'e'] },
			rejected: 'b',
			slid: { side: 1, picture: 'c' },
		})
	})

	// spec: SERIES-010.5
	it('does not reject a decided other photo', () => {
		const outcome = winnerDecision({ pair: ['decided', 'b'], queue: ['c'] }, 1, 'picked', undecided)

		expect(outcome.rejected).toBeNull()
		expect(outcome.candidates).toEqual({ pair: ['c', 'b'], queue: [] })
	})

	// spec: SERIES-010.6
	it('slides the next candidate in on the side of a rejected photo', () => {
		expect(winnerDecision(SERIES, 0, 'rejected', undecided)).toEqual({
			candidates: { pair: ['c', 'b'], queue: ['d', 'e'] },
			rejected: null,
			slid: { side: 0, picture: 'c' },
		})
	})

	// spec: SERIES-010.6
	it('leaves the pair as it is on unflag, and once no candidate is left', () => {
		expect(winnerDecision(SERIES, 0, 'unflagged', undecided)).toEqual({ candidates: SERIES, rejected: null, slid: null })
		expect(winnerDecision({ pair: ['a', 'b'], queue: [] }, 0, 'picked', undecided)).toEqual({ candidates: { pair: ['a', 'b'], queue: [] }, rejected: 'b', slid: null })
	})
})

describe('skipCandidate', () => {
	// spec: SERIES-010.6
	it('replaces the photo on the given side without deciding', () => {
		expect(skipCandidate(SERIES, 1)).toEqual({ candidates: { pair: ['a', 'c'], queue: ['d', 'e'] }, rejected: null, slid: { side: 1, picture: 'c' } })
	})

	// spec: SERIES-010.6
	it('gives null once no candidate is left', () => {
		expect(skipCandidate({ pair: ['a', 'b'], queue: [] }, 1)).toBeNull()
	})
})

describe('orderedPair', () => {
	const times = new Map([['early', 10], ['late', 20]])
	const timeOf = (picture: string) => times.get(picture) ?? null

	// spec: SERIES-010.13
	it('makes the earlier capture A, whatever the selection order', () => {
		expect(orderedPair('late', 'early', timeOf)).toEqual(['early', 'late'])
		expect(orderedPair('early', 'late', timeOf)).toEqual(['early', 'late'])
	})

	// spec: SERIES-010.13
	it('puts a picture without a capture time last and keeps the order on a tie', () => {
		expect(orderedPair('none', 'late', timeOf)).toEqual(['late', 'none'])
		expect(orderedPair('late', 'none', timeOf)).toEqual(['late', 'none'])
		expect(orderedPair('x', 'y', timeOf)).toEqual(['x', 'y'])
	})
})

describe('seriesCandidates', () => {
	// spec: SERIES-010.13
	it('pairs the given two and queues the rest of the series in its order', () => {
		expect(seriesCandidates(['a', 'b', 'c', 'd'], 'c', 'a')).toEqual({ pair: ['c', 'a'], queue: ['b', 'd'] })
	})
})

describe('swapCandidates', () => {
	// spec: SERIES-010.9
	it('exchanges A and B and keeps the queue', () => {
		expect(swapCandidates(SERIES)).toEqual({ pair: ['b', 'a'], queue: ['c', 'd', 'e'] })
	})
})
