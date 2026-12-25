// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'

import { onBeforeUnmount, watch } from 'vue'
import { clearStripRoom, setStripRoom } from './strip-room.ts'

/** Keeps room for a strip while `shown`, at its last measured height while its open panel replaces it. */
export function useStripRoom(strip: Readonly<Ref<HTMLElement | null>>, shown: () => boolean): void {
	const owner = Symbol('strip')
	let observer: ResizeObserver | undefined

	watch([strip, shown], ([element, isShown]) => {
		observer?.disconnect()
		if (!isShown) {
			clearStripRoom(owner)
			return
		}
		if (element === null) {
			return
		}
		const measure = () => setStripRoom(owner, element.offsetHeight)
		measure()
		if (typeof ResizeObserver !== 'undefined') {
			observer = new ResizeObserver(measure)
			observer.observe(element)
		}
	}, { immediate: true, flush: 'post' })

	onBeforeUnmount(() => {
		observer?.disconnect()
		clearStripRoom(owner)
	})
}
