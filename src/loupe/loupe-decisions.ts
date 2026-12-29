// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DecisionIntent } from '../logic/decision-change.ts'
import type { Decision } from '../logic/decision.ts'
import type { HotkeyIntent } from '../logic/hotkeys.ts'
import type { SwipeDirection, SwipeSetting } from '../logic/loupe-gesture.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { Toast } from '../shared/toast.ts'

import { computed } from 'vue'
import { swipeInBrowseText } from '../browse/view-text.ts'
import { commonDecision } from '../logic/decision-change.ts'
import { isDecided, nextUndecided } from '../logic/decision.ts'
import { stepRating } from '../logic/hotkeys.ts'
import { swipeFlag } from '../logic/loupe-gesture.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'

/** What the loupe's decisions read from it and hand to it. */
export interface LoupeDecisionsContext<P extends Picture<{ readonly fileId: PictureId }>> {
	readonly pictures: () => readonly P[]
	readonly index: () => number
	readonly decisionOf: (picture: P) => Decision
	/** Whether the picture counts as decided, by its flag unless given (SERIES-005.14). */
	readonly decidedOf?: ((picture: P) => boolean) | undefined
	/** Decides the picture, at once, as the cull does. */
	readonly decide: (intent: DecisionIntent, picture: P) => void
	readonly go: (index: number) => void
	readonly setFlagButtonsShown: (shown: boolean) => void
	/** What each swipe sets, from the settings. */
	readonly swipes: () => SwipeSetting
	/** Whether a pick or reject moves on to the next undecided picture, from the settings and the view. */
	readonly autoAdvance: () => boolean
	/** Whether a vertical swipe decides: not in the Browse view (BROWSE-002.11). */
	readonly swipeDecides?: (() => boolean) | undefined
	readonly toast: (toast: Toast) => void
	/** Called when a flag left no undecided picture in the loupe. */
	readonly allDecided: () => void
	/** Called when a flag that advances decided the last picture of the loupe (LOUPE-002.30). */
	readonly atEnd?: (() => void) | undefined
}

/** The shown picture's decision controls: with auto-advance on, a pick or reject moves on to the next undecided picture. */
export function useLoupeDecisions<P extends Picture<{ readonly fileId: PictureId }>>(context: LoupeDecisionsContext<P>) {
	const shown = () => context.pictures()[context.index()]!
	/** Whether the view shows no photo, so nothing is decided (LOUPE-002.31). */
	const empty = () => context.pictures().length === 0
	const decidedOf = context.decidedOf ?? ((picture: P) => isDecided(context.decisionOf(picture)))
	const common = computed(() => commonDecision(empty() ? [] : [{ picture: shown(), decision: context.decisionOf(shown()) }]))

	/** Decides the shown picture, then advances when it set a flag; returns whether it moved. */
	function decide(intent: DecisionIntent): boolean {
		if (empty()) {
			return false
		}
		const picture = shown()
		context.decide(intent, picture)
		const advances = intent.kind === 'flag' && context.autoAdvance() && isDecided(context.decisionOf(picture))
		const next = advances ? nextUndecided(context.pictures(), context.index(), decidedOf) : null
		if (next !== null) {
			context.go(next)
		} else if (advances && context.index() === context.pictures().length - 1) {
			context.atEnd?.()
		}
		if (next === null && intent.kind === 'flag' && context.pictures().every(decidedOf)) {
			context.allDecided()
		}
		return next !== null
	}

	/** Decides by a key: a star step counts from the shown rating, and `advance` goes on unless the decision moved. */
	function decideByKey(intent: HotkeyIntent, advance: boolean) {
		if (empty()) {
			return
		}
		const index = context.index()
		const resolved = intent.kind === 'ratingStep' ? { kind: 'rating' as const, rating: stepRating(context.decisionOf(shown()).rating, intent.step) } : intent
		if (!decide(resolved) && advance) {
			context.go(index + 1)
		}
	}

	/** Sets the flag the swipe stands for, if any; in Browse it says where a swipe decides instead. */
	function swipe(direction: SwipeDirection) {
		const flag = swipeFlag(direction, context.swipes())
		if (flag !== null && context.swipeDecides?.() === false) {
			context.toast({ message: swipeInBrowseText(), action: null })
		} else if (flag !== null) {
			decide({ kind: 'flag', flag })
		}
	}

	/** Shows or hides the large flag buttons and says how to get them back, by the key when `byKey`. */
	function setFlagButtonsShown(flagButtonsShown: boolean, byKey = false) {
		context.setFlagButtonsShown(flagButtonsShown)
		context.toast(flagButtonsShown
			? { message: t('honeycomb', 'Flag buttons shown'), action: null }
			: {
					message: byKey
						? t('honeycomb', 'Flag buttons hidden · {key} shows them', { key: keyCap('flag-buttons') })
						: hiddenByTouchText(),
					action: { label: t('honeycomb', 'Show'), run: () => setFlagButtonsShown(true) },
				})
	}

	/** How to decide and get the flag buttons back without a key: by a swipe, unless none decides. */
	function hiddenByTouchText() {
		const swipes = context.swipes()
		return (swipes.up === null && swipes.down === null) || context.swipeDecides?.() === false
			? t('honeycomb', 'Flag buttons hidden, and no swipe decides: the flag at the top shows them')
			: t('honeycomb', 'Flag buttons hidden · swipe to decide, the flag at the top shows them')
	}

	return { common, decide, decideByKey, swipe, setFlagButtonsShown }
}
