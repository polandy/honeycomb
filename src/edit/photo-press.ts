// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Schedule } from '../logic/long-press.ts'

import { onBeforeUnmount, onMounted } from 'vue'
import { longPress } from '../logic/long-press.ts'
import { WINDOW_BLUR } from './use-compare.ts'

const MOUSE = 'mouse'
/** How long a finger rests on the photo before *Before* shows. */
const HOLD_MS = 500

/** The long press of one finger on the photo, which holds *Before* until it ends; `hold` hears both. */
export function usePhotoPress(schedule: Schedule, hold: (down: boolean) => void) {
	const press = longPress(schedule, HOLD_MS)
	const fingers = new Set<number>()
	let isHolding = false

	/** Ends the press; lets *Before* go if it holds it. */
	function end() {
		press.stop()
		if (isHolding) {
			isHolding = false
			hold(false)
		}
	}
	/** Forgets the fingers too, whose release may never come. */
	function drop() {
		fingers.clear()
		end()
	}

	onMounted(() => window.addEventListener(WINDOW_BLUR, drop))
	onBeforeUnmount(() => {
		window.removeEventListener(WINDOW_BLUR, drop)
		press.stop()
	})

	return {
		isHolding: () => isHolding,
		/** One finger alone may hold; a second one ends it. */
		down(event: PointerEvent) {
			fingers.add(event.pointerId)
			if (fingers.size > 1) {
				end()
			} else if (event.pointerType !== MOUSE || event.button === 0) {
				press.down(event.clientX, event.clientY, () => {
					isHolding = true
					hold(true)
				})
			}
		},
		/** A finger that moves too far before the hold is a drag. */
		move(event: PointerEvent) {
			if (fingers.has(event.pointerId) && !isHolding) {
				press.move(event.clientX, event.clientY)
			}
		},
		/** A lifted or cancelled finger. */
		up(event: PointerEvent) {
			if (fingers.delete(event.pointerId)) {
				end()
			}
		},
		drop,
	}
}
