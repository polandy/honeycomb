// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'

import { onBeforeUnmount, watchPostEffect } from 'vue'
import { clearStripRoom, setStripRoom } from './strip-room.ts'

/** Keeps room for a strip while `shown`, at its last measured height while its open panel replaces it. */
export function useStripRoom(strip: Readonly<Ref<HTMLElement | null>>, shown: () => boolean): void {
	const owner = Symbol()

	watchPostEffect((onCleanup) => {
		if (!shown()) {
			clearStripRoom(owner)
			return
		}
		const element = strip.value
		if (element === null) {
			return
		}
		const measure = () => setStripRoom(owner, element.offsetHeight)
		measure()
		if (typeof ResizeObserver !== 'undefined') {
			const observer = new ResizeObserver(measure)
			observer.observe(element)
			onCleanup(() => observer.disconnect())
		}
	})

	onBeforeUnmount(() => clearStripRoom(owner))
}
