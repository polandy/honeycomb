// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { ObserveNear } from '../shared/observe-near.ts'

import { computed, ref, watch } from 'vue'
import { ROW_WINDOW_STEP } from '../logic/row-window.ts'

/** The rows a long list shows: the first step, one step more each time `sentinel` comes near, the first step again on `restart` (FOLDERS-007.30). */
export function useRowWindow(total: () => number, restart: () => unknown, sentinel: Readonly<Ref<Element | null>>, root: Readonly<Ref<Element | null>>, observeNear: ObserveNear) {
	const shown = ref(ROW_WINDOW_STEP)
	const more = computed(() => shown.value < total())

	watch(restart, () => (shown.value = ROW_WINDOW_STEP))

	watch(sentinel, (target, _, onCleanup) => {
		if (target !== null) {
			onCleanup(observeNear(target, root.value, () => (shown.value += ROW_WINDOW_STEP)))
		}
	})

	return { shown, more }
}
