// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { LevelScrolls } from '../logic/level-scroll.ts'

import { nextTick } from 'vue'
import { openLevelScroll } from '../logic/level-scroll.ts'

/** Shows another level through `show`: at its top, or where a level above was left, with the rows it had shown (FOLDERS-009.32). */
export function useLevelScroll(scroller: Readonly<Ref<HTMLElement | null>>, shown: Ref<number>, current: () => string | null) {
	let saved: LevelScrolls = new Map()

	return async function openLevel(path: string | null, show: () => void): Promise<void> {
		const opened = openLevelScroll(saved, current(), { top: scroller.value?.scrollTop ?? 0, shown: shown.value }, path)
		saved = opened.saved
		show()
		await nextTick()
		shown.value = Math.max(shown.value, opened.restore?.shown ?? 0)
		await nextTick()
		if (scroller.value !== null) {
			scroller.value.scrollTop = opened.restore?.top ?? 0
		}
	}
}
