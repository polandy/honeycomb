// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../src/logic/decision.ts'
import type { Settings } from '../../src/logic/settings.ts'

import { describe, expect, it } from 'vitest'
import { shallowRef } from 'vue'
import { UNDECIDED } from '../../src/logic/decision.ts'
import { DEFAULT_SETTINGS } from '../../src/logic/settings.ts'
import { useComparePair } from '../../src/series/compare-two.ts'

interface Shot { readonly name: string, readonly time: number | null }

/** A two-photo compare over named shots, captured in name order, that keeps its decisions and an undo stack itself. */
function pairOf(winner = false) {
	const shots = new Map(['a', 'b', 'c', 'd', 'late', 'none'].map((name, at) => [name, { name, time: name === 'none' ? null : at }]))
	const decisions = shallowRef(new Map<string, Decision>())
	const undoStack: Map<string, Decision>[] = []
	const settings = shallowRef<Settings>({ ...DEFAULT_SETTINGS, compareWinnerMode: winner })
	const calls: string[] = []
	const held: boolean[] = []
	const landed: string[] = []
	const decisionOf = (shot: Shot) => decisions.value.get(shot.name) ?? UNDECIDED
	const setFlags = (changes: [Shot, Decision['flag']][]) => {
		undoStack.push(decisions.value)
		decisions.value = new Map([...decisions.value, ...changes.map(([shot, flag]): [string, Decision] => [shot.name, { ...decisionOf(shot), flag }])])
	}
	const pair = useComparePair<Shot>({
		decisionOf,
		decide: (intent, shot) => {
			calls.push(`${intent.kind === 'flag' ? intent.flag : intent.kind} ${shot.name}`)
			if (intent.kind === 'flag') {
				setFlags([[shot, intent.flag]])
			}
		},
		pickRest: (picked, rest) => {
			calls.push(`pick ${picked.name}, reject ${rest.map(({ name }) => name).join(' ')}`)
			setFlags([[picked, 'picked'], ...rest.map((shot): [Shot, Decision['flag']] => [shot, 'rejected'])])
		},
		undo: () => {
			calls.push('undo')
			decisions.value = undoStack.pop() ?? decisions.value
		},
		captureTime: (shot) => shot.time,
		nameOf: (shot) => shot.name,
		settings: () => settings.value,
		updateSettings: (patch) => {
			settings.value = { ...settings.value, ...patch }
		},
		holdHashes: (hold) => held.push(hold),
	})
	const shot = (name: string) => shots.get(name)!
	const shown = () => pair.candidates.value?.pair.map(({ name }) => name) ?? null
	const queued = () => pair.candidates.value?.queue.map(({ name }) => name) ?? null
	const flagOf = (name: string) => decisionOf(shot(name)).flag
	const series = (...names: string[]) => names.map(shot)
	return { pair, calls, held, landed, settings, shot, shown, queued, flagOf, series }
}

describe('useComparePair', () => {
	// spec: SERIES-010.13
	it('opens a selection of two with the earlier capture as A, without a queue', () => {
		const { pair, held, shot, shown, queued } = pairOf()

		pair.openSelection(shot('late'), shot('a'))

		expect(pair.open.value).toBe(true)
		expect(pair.origin.value).toBe('selection')
		expect(shown()).toEqual(['a', 'late'])
		expect(queued()).toEqual([])
		expect(held).toEqual([true])
		pair.close()
		expect(pair.open.value).toBe(false)
		expect(pair.candidates.value).toBeNull()
		expect(held).toEqual([true, false])
	})

	// spec: SERIES-010.13
	it('opens a series on its first two pictures and queues the rest', () => {
		const { pair, series, shown, queued } = pairOf()

		pair.openSeries(series('a', 'b', 'c', 'd'))

		expect(pair.origin.value).toBe('series')
		expect(shown()).toEqual(['a', 'b'])
		expect(queued()).toEqual(['c', 'd'])
	})

	// spec: SERIES-010.13
	it('opens from the loupe with the open photo as A and lands the loupe on A when it closes', () => {
		const { pair, series, shot, shown, queued, landed } = pairOf()

		pair.openLoupe(shot('c'), shot('a'), series('a', 'b', 'c', 'd'), (picture) => landed.push(picture.name))
		pair.swap()
		pair.close()

		expect(shown()).toBeNull()
		expect(landed).toEqual(['a'])
		pair.openLoupe(shot('c'), shot('a'), series('a', 'b', 'c', 'd'), () => undefined)
		expect(shown()).toEqual(['c', 'a'])
		expect(queued()).toEqual(['b', 'd'])
	})

	// spec: SERIES-010.4
	it('flags either side on its own outside winner mode and leaves the pair', () => {
		const { pair, series, shown, flagOf, calls } = pairOf()
		pair.openSeries(series('a', 'b', 'c'))

		pair.decide(1, 'picked')
		pair.decide(0, 'rejected')
		pair.decide(0, 'rejected')

		expect(calls).toEqual(['picked b', 'rejected a'])
		expect(flagOf('a')).toBe('rejected')
		expect(flagOf('b')).toBe('picked')
		expect(shown()).toEqual(['a', 'b'])
	})

	// spec: SERIES-010.5, SERIES-010.7
	it('in winner mode keeps a pick, rejects the undecided other and slides the next candidate in', () => {
		const { pair, series, shown, queued, flagOf, calls } = pairOf(true)
		pair.openSeries(series('a', 'b', 'c', 'd'))

		expect(pair.winnerOn.value).toBe(true)
		pair.decide(0, 'picked')

		expect(calls).toEqual(['pick a, reject b'])
		expect(flagOf('b')).toBe('rejected')
		expect(shown()).toEqual(['a', 'c'])
		expect(queued()).toEqual(['d'])
		expect(pair.message.value).toBe('c slides in as B.')
		expect(pair.next.value).toEqual({ name: 'd', left: 1 })
	})

	// spec: SERIES-010.6
	it('in winner mode slides the next candidate in on the side of a reject, and stops once none is left', () => {
		const { pair, series, shown, queued } = pairOf(true)
		pair.openSeries(series('a', 'b', 'c'))

		pair.decide(1, 'rejected')
		expect(shown()).toEqual(['a', 'c'])
		pair.decide(1, 'rejected')

		expect(shown()).toEqual(['a', 'c'])
		expect(queued()).toEqual([])
		expect(pair.next.value).toBeNull()
		expect(pair.message.value).toBe('No candidate is left: the series is decided.')
	})

	// spec: SERIES-010.6
	it('skips to the next candidate on the side that is not active without deciding', () => {
		const { pair, series, shown, calls } = pairOf(true)
		pair.openSeries(series('a', 'b', 'c'))

		pair.nextCandidate(0)

		expect(shown()).toEqual(['a', 'c'])
		expect(calls).toEqual([])
		expect(pair.message.value).toBe('Skipped without deciding. c slides in as B.')
		pair.nextCandidate(0)
		expect(shown()).toEqual(['a', 'c'])
		expect(pair.message.value).toBe('No candidate is left: the series is decided.')
	})

	// spec: SERIES-010.7
	it('needs a queue for winner mode and remembers the choice in the settings', () => {
		const { pair, series, shot, settings } = pairOf(true)
		pair.openSelection(shot('a'), shot('b'))

		expect(pair.winnerOn.value).toBe(false)
		pair.toggleWinner()
		expect(pair.winnerOn.value).toBe(false)
		expect(pair.message.value).toBe('Winner mode needs a series with more candidates; this pair has none.')
		pair.close()

		pair.openSeries(series('a', 'b', 'c'))
		expect(pair.winnerOn.value).toBe(true)
		pair.toggleWinner()
		expect(pair.winnerOn.value).toBe(false)
		expect(settings.value.compareWinnerMode).toBe(false)
		expect(pair.message.value).toBe('Winner mode off.')
	})

	// spec: SERIES-010.8
	it('undoes a winner step whole: both flags and the pair before it', () => {
		const { pair, series, shown, queued, flagOf, calls } = pairOf(true)
		pair.openSeries(series('a', 'b', 'c', 'd'))
		pair.decide(1, 'rejected')
		pair.decide(0, 'picked')

		pair.undo()
		expect(shown()).toEqual(['a', 'c'])
		expect(flagOf('a')).toBe('unflagged')
		expect(flagOf('c')).toBe('unflagged')
		pair.undo()

		expect(shown()).toEqual(['a', 'b'])
		expect(queued()).toEqual(['c', 'd'])
		expect(flagOf('b')).toBe('unflagged')
		expect(calls.filter((call) => call === 'undo')).toHaveLength(2)
		expect(pair.message.value).toBe('Undone.')
	})

	// spec: SERIES-010.8
	it('restores a skipped pair without undoing a decision, and hands an undo past its steps on', () => {
		const { pair, series, shown, calls } = pairOf(true)
		pair.openSeries(series('a', 'b', 'c'))
		pair.nextCandidate(0)

		pair.undo()
		expect(shown()).toEqual(['a', 'b'])
		expect(calls).toEqual([])
		pair.undo()
		expect(calls).toEqual(['undo'])
	})

	// spec: SERIES-010.9
	it('swaps A and B with their undo steps and names the new A', () => {
		const { pair, series, shown } = pairOf(true)
		pair.openSeries(series('a', 'b', 'c'))
		pair.decide(1, 'rejected')

		pair.swap()
		expect(shown()).toEqual(['c', 'a'])
		expect(pair.message.value).toBe('Swapped: c is A.')
		pair.undo()

		expect(shown()).toEqual(['b', 'a'])
	})

	// spec: SERIES-010.13
	it('does nothing while closed', () => {
		const { pair, calls } = pairOf(true)

		pair.decide(0, 'picked')
		pair.nextCandidate(0)
		pair.swap()
		pair.close()

		expect(calls).toEqual([])
		expect(pair.candidates.value).toBeNull()
	})
})
