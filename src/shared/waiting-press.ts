// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'

import { shallowRef, watch } from 'vue'

/** A press on `subject` that comes before it is ready is kept and acts once it is, unless the subject changes first (LOUPE-002.35). */
export function useWaitingPress<S>(subject: Readonly<Ref<S>>, ready: Ref<boolean>, act: () => void) {
	const waiting = shallowRef<S | null>(null)
	watch([ready, subject], () => {
		if (waiting.value !== subject.value) {
			waiting.value = null
		} else if (ready.value) {
			waiting.value = null
			act()
		}
	})
	return {
		/** Acts now when the subject is ready, else keeps the press until it is. */
		press() {
			if (ready.value) {
				act()
			} else {
				waiting.value = subject.value
			}
		},
	}
}
