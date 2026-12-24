// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HoldSource } from '../logic/edit/compare.ts'

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { NO_HOLD, splitAt, withHold } from '../logic/edit/compare.ts'

/** The events that end a hold wherever the finger is. */
export const WINDOW_BLUR = 'blur'
const POINTER_DOWN = 'pointerdown'

/** Where the divider starts, as a share of the photo. */
const SPLIT_START = 0.5

/** *Before* and the split view of an open edit, while `ready` says there is a photo to compare; neither changes the edit. */
export function useCompare(ready: () => boolean) {
	const holding = shallowRef(NO_HOLD)
	const split = ref<number | null>(null)
	const release = () => void (holding.value = NO_HOLD)

	const listening = new AbortController()
	window.addEventListener(WINDOW_BLUR, release, { signal: listening.signal })
	// A second finger ends the hold wherever it lands.
	window.addEventListener(POINTER_DOWN, (event) => void (event instanceof PointerEvent && !event.isPrimary && release()), { capture: true, signal: listening.signal })
	onScopeDispose(() => listening.abort())
	watch(ready, (is) => void (is || release()))

	return {
		isHeld: computed(() => holding.value.size > 0),
		split: computed(() => split.value),
		hold: (source: HoldSource, isDown: boolean) => void (holding.value = withHold(holding.value, source, isDown && ready())),
		/** Turns the split view on, in the middle, or off. */
		toggle: () => {
			if (ready()) {
				split.value = split.value === null ? SPLIT_START : null
			}
		},
		move: (position: number) => void (split.value = splitAt(position, 1)),
	}
}
