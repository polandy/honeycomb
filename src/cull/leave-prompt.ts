// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ref } from 'vue'

/** Asks before an in-app leave of the cull while a save is pending; Cancel keeps the user in the cull (XMP-008.23). */
export function useLeavePrompt(pending: () => number) {
	const asking = ref(false)
	let leave: (() => void) | null = null
	let stay: (() => void) | null = null

	/** Runs `go` at once, or after the user confirmed while a save is pending; `onStay` runs on cancel. */
	function request(go: () => void, onStay?: () => void) {
		if (pending() === 0) {
			go()
			return
		}
		leave = go
		stay = onStay ?? null
		asking.value = true
	}

	/**
	 *
	 */
	function close(): { leave: (() => void) | null, stay: (() => void) | null } {
		const closed = { leave, stay }
		leave = null
		stay = null
		asking.value = false
		return closed
	}

	return {
		asking,
		request,
		/** Leaves after the question. */
		confirm: () => close().leave?.(),
		/** Stays in the cull after the question. */
		cancel: () => close().stay?.(),
	}
}
