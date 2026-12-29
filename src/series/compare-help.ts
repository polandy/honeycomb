// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { KEYDOWN } from '../shared/hotkeys-flow.ts'

/** The two-photo compare's list of keys and the key press it was open for, which the list or its dialog may have closed before the view sees it. */
export function useCompareHelp() {
	const open = shallowRef(false)
	let pressed: KeyboardEvent | null = null
	const note = (event: KeyboardEvent) => {
		pressed = open.value ? event : null
	}
	onMounted(() => window.addEventListener(KEYDOWN, note, true))
	onBeforeUnmount(() => window.removeEventListener(KEYDOWN, note, true))
	return { open, takes: (event: KeyboardEvent) => open.value || event === pressed }
}
