// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getCurrentScope, onScopeDispose, watch } from 'vue'

/** Asks before the window closes or reloads while `active` is true, so a delete, a move or an unsaved decision is not cut off (DELETE-002.34, XMP-008.19). */
export function useLeaveGuard(active: () => boolean, target: EventTarget = window) {
	const ask = (event: Event) => event.preventDefault()
	watch(active, (on) => {
		if (on) {
			target.addEventListener('beforeunload', ask)
		} else {
			target.removeEventListener('beforeunload', ask)
		}
	}, { immediate: true, flush: 'sync' })
	if (getCurrentScope() !== undefined) {
		onScopeDispose(() => target.removeEventListener('beforeunload', ask))
	}
}
