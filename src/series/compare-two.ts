// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Side } from '../logic/compare-pair.ts'
import type { Candidates, Slid } from '../logic/compare-winner.ts'
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { Decision, Flag } from '../logic/decision.ts'
import type { Settings } from '../logic/settings.ts'

import { computed, ref, shallowRef } from 'vue'
import { otherSide } from '../logic/compare-pair.ts'
import { orderedPair, seriesCandidates, skipCandidate, swapCandidates, winnerDecision } from '../logic/compare-winner.ts'
import { t } from '../shared/l10n.ts'

/** Where the two-photo compare was opened from. */
export type CompareOrigin = 'selection' | 'series' | 'loupe'

/** What the two-photo compare reads from the cull and hands to it. */
export interface ComparePairContext<P> {
	readonly decisionOf: (picture: P) => Decision
	readonly decide: (intent: DecisionIntent, picture: P) => void
	readonly pickRest: (picked: P, rest: readonly P[]) => void
	readonly undo: () => void
	readonly captureTime: (picture: P) => number | null
	readonly nameOf: (picture: P) => string
	readonly settings: () => Settings
	readonly updateSettings: (patch: Partial<Settings>) => void
	readonly holdHashes: (hold: boolean) => void
}

/** One undoable step: the candidates before it and whether it wrote a decision. */
interface Step<P> {
	readonly candidates: Candidates<P>
	readonly decided: boolean
}

/** The next candidate's name and how many are queued. */
export interface NextCandidate {
	readonly name: string
	readonly left: number
}

/** The letter of a side. */
const sideLetter = (side: Side) => side === 0 ? 'A' : 'B'

/** The two-photo compare's pictures, decisions, winner mode and undo (SERIES-010). */
export function useComparePair<P>(context: ComparePairContext<P>) {
	const open = ref(false)
	const origin = ref<CompareOrigin | null>(null)
	const candidates = shallowRef<Candidates<P> | null>(null)
	const winnerOn = ref(false)
	const message = ref('')
	let history: Step<P>[] = []
	let land: ((picture: P) => void) | null = null

	const next = computed((): NextCandidate | null => {
		const [first] = candidates.value?.queue ?? []
		return first === undefined ? null : { name: context.nameOf(first), left: candidates.value!.queue.length }
	})

	/** Opens on the given candidates; only the compare from the series finds the hashes already held. */
	function start(shown: Candidates<P>, from: CompareOrigin) {
		candidates.value = shown
		origin.value = from
		history = []
		message.value = ''
		winnerOn.value = shown.queue.length > 0 && context.settings().compareWinnerMode
		open.value = true
		if (from !== 'series') {
			context.holdHashes(true)
		}
	}

	/** Opens two selected pictures, the earlier capture as A. */
	function openSelection(first: P, second: P) {
		const [a, b] = orderedPair(first, second, context.captureTime)
		start({ pair: [a, b], queue: [] }, 'selection')
	}

	/** Opens a series on its first two pictures and queues the rest. */
	function openSeries(members: readonly P[]) {
		if (members.length >= 2) {
			start(seriesCandidates(members, members[0]!, members[1]!), 'series')
		}
	}

	/** Opens the loupe's picture as A against another of its series; `onLand` gets A on closing. */
	function openLoupe(picture: P, other: P, members: readonly P[], onLand: (picture: P) => void) {
		start(seriesCandidates(members, picture, other), 'loupe')
		land = onLand
	}

	/** Closes the compare; from the loupe, the loupe lands on A. */
	function close() {
		const shown = candidates.value
		if (!open.value || shown === null) {
			return
		}
		const onLand = land
		if (origin.value !== 'series') {
			context.holdHashes(false)
		}
		open.value = false
		origin.value = null
		candidates.value = null
		land = null
		onLand?.(shown.pair[0])
	}

	/** The status after a candidate slid in, or once none is left. */
	function slidText(slid: Slid<P> | null): string {
		return slid === null
			? t('honeycomb', 'No candidate is left: the series is decided.')
			: t('honeycomb', '{name} slides in as {side}.', { name: context.nameOf(slid.picture), side: sideLetter(slid.side) })
	}

	/** Flags a picture unless it already has that flag; true when it wrote. */
	function flag(picture: P, value: Flag): boolean {
		if (context.decisionOf(picture).flag === value) {
			return false
		}
		context.decide({ kind: 'flag', flag: value }, picture)
		return true
	}

	/** Pick, Unflag or Reject one side; in winner mode the next candidate slides in. */
	function decide(side: Side, value: Flag) {
		const shown = candidates.value
		if (shown === null) {
			return
		}
		const picture = shown.pair[side]
		if (!winnerOn.value || value === 'unflagged') {
			if (flag(picture, value)) {
				history.push({ candidates: shown, decided: true })
			}
			return
		}
		const step = winnerDecision(shown, side, value, (other) => context.decisionOf(other).flag === 'unflagged')
		if (step.rejected !== null) {
			context.pickRest(picture, [step.rejected])
		}
		const decided = step.rejected !== null || flag(picture, value)
		history.push({ candidates: shown, decided })
		candidates.value = step.candidates
		message.value = slidText(step.slid)
	}

	/** Replaces the photo opposite the active one with the next candidate, without deciding. */
	function nextCandidate(active: Side) {
		const shown = candidates.value
		if (shown === null) {
			return
		}
		const step = skipCandidate(shown, otherSide(active))
		if (step === null) {
			message.value = slidText(null)
			return
		}
		history.push({ candidates: shown, decided: false })
		candidates.value = step.candidates
		message.value = `${t('honeycomb', 'Skipped without deciding.')} ${slidText(step.slid)}`
	}

	/** Exchanges A and B, the undo steps with them. */
	function swap() {
		const shown = candidates.value
		if (shown === null) {
			return
		}
		candidates.value = swapCandidates(shown)
		history = history.map((step) => ({ ...step, candidates: swapCandidates(step.candidates) }))
		message.value = t('honeycomb', 'Swapped: {name} is A.', { name: context.nameOf(shown.pair[1]) })
	}

	/** Turns winner mode on or off and remembers it; without a queue it stays off. */
	function toggleWinner() {
		if (candidates.value === null) {
			return
		}
		if (candidates.value.queue.length === 0 && !winnerOn.value) {
			message.value = t('honeycomb', 'Winner mode needs a series with more candidates; this pair has none.')
			return
		}
		winnerOn.value = !winnerOn.value
		context.updateSettings({ compareWinnerMode: winnerOn.value })
		message.value = winnerOn.value ? t('honeycomb', 'Winner mode on.') : t('honeycomb', 'Winner mode off.')
	}

	/** Undoes the last step whole, its flags and the pair before it; past its steps, the cull's undo. */
	function undo() {
		const step = history.pop()
		if (step === undefined || step.decided) {
			context.undo()
		}
		if (step !== undefined) {
			candidates.value = step.candidates
		}
		message.value = t('honeycomb', 'Undone.')
	}

	return { open, origin, candidates, winnerOn, message, next, openSelection, openSeries, openLoupe, close, decide, nextCandidate, swap, toggleWinner, undo, canUndo: () => history.length > 0 }
}

/** The two-photo compare flow. */
export type ComparePairFlow<P> = ReturnType<typeof useComparePair<P>>
