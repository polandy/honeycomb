// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef } from 'vue'

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { headerHiddenAfter } from '../logic/header-scroll.ts'

/** Whether the header hides on a scroll down: a phone, or a touch screen turned to its side (FOLDERS-009.31). */
export const HIDE_HEADER_QUERY = '(max-width: 520px), (pointer: coarse) and (max-height: 520px)'

const SCROLL_EVENT = 'scroll'

/** Whether the sticky header inside `scroller` is hidden by the scroll; always false while `enabled` is off. */
export function useHeaderHide(scroller: Readonly<ShallowRef<HTMLElement | null>>, enabled: Readonly<Ref<boolean>>, headerSelector: string): Readonly<Ref<boolean>> {
	const hidden = ref(false)
	let previousTop = 0

	/** Follows one scroll step of the list. */
	function onScroll(event: Event) {
		const element = event.currentTarget as HTMLElement // cast: the listener sits on the scroller
		const header = element.querySelector<HTMLElement>(headerSelector)
		const top = element.scrollTop
		hidden.value = enabled.value && headerHiddenAfter({
			hidden: hidden.value,
			previousTop,
			top,
			scrollHeight: element.scrollHeight,
			clientHeight: element.clientHeight,
			headerHeight: header?.offsetHeight ?? 0,
		})
		previousTop = top
	}

	onMounted(() => scroller.value?.addEventListener(SCROLL_EVENT, onScroll, { passive: true }))
	onBeforeUnmount(() => scroller.value?.removeEventListener(SCROLL_EVENT, onScroll))
	watch(enabled, (on) => {
		if (!on) {
			hidden.value = false
		}
	})
	return hidden
}
