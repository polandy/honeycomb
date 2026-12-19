// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref, ShallowRef } from 'vue'

import { nextTick, onMounted, watch } from 'vue'
import { logger } from '../shared/logger.ts'

/** Moves the focus to the page heading where the folder menu or the Duplicates hand-off opened the page (SELFOLDERS-001.13, .14). */
export function useTitleFocus(title: Readonly<ShallowRef<{ $el: HTMLElement } | null>>, scopeStart: Readonly<Ref<unknown>>) {
	let handedOff = false
	/** Focuses the heading once the page has rendered. */
	function focusTitle(): void {
		nextTick().then(() => title.value?.$el.querySelector('h2')?.focus()).catch((error: unknown) => logger.error('Could not focus the page heading.', { error }))
	}
	onMounted(() => {
		if (scopeStart.value !== null || handedOff) {
			focusTitle()
		}
	})
	watch(scopeStart, (start, before) => {
		if (start !== null && before === null) {
			focusTitle()
		}
	})
	return {
		/** The hand-off opened a folder's detail; focus now when mounted, else once it mounts. */
		handedOff(): void {
			handedOff = true
			if (title.value !== null) {
				focusTitle()
			}
		},
	}
}
