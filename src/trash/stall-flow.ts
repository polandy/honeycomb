// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Schedule } from '../logic/long-press.ts'

import { ref } from 'vue'
import { STALL_MS } from '../shared/feedback.ts'

/** The note that a run without an answer for 10 s is still working (DELETE-002.47). */
export function useStall(schedule: Schedule) {
	const stalled = ref(false)
	let cancel = () => {}

	/** Takes the note back and, while the run is `going`, waits for the next answer anew. */
	function arm(going: boolean): void {
		cancel()
		stalled.value = false
		cancel = going ? schedule(() => (stalled.value = true), STALL_MS) : () => {}
	}

	return { stalled, arm }
}
