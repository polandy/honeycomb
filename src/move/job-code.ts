// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Settings } from '../logic/settings.ts'

import { computed, readonly, ref } from 'vue'
import { addJobCode, jobCodeReady, typedJobCode } from '../logic/job-codes.ts'
import { sanitiseValue } from '../logic/name-template/sanitise.ts'

/** The move dialog's job code: always asked, required when a pattern uses it, prefilled with the last one (MOVE-005). */
export function useJobCode(settings: () => Settings, uses: () => boolean) {
	const code = ref('')
	const asked = ref(false)
	const needed = computed(uses)
	const ready = computed(() => !needed.value || jobCodeReady(code.value))
	return {
		code: readonly(code),
		needed,
		sanitised: computed(() => sanitiseValue(code.value)),
		ready,
		/** Whether a missing code is shown: once the user left the field or went on. */
		missing: computed(() => asked.value && !ready.value),
		/** Marks the code as asked for, on blur, *Next* or *Move*. */
		ask: () => {
			asked.value = true
		},
		recent: computed(() => settings().moveJobCodes),
		/** Starts a move with the last job code. */
		reset: () => {
			asked.value = false
			code.value = settings().moveJobCodes[0] ?? ''
		},
		/** Takes the typed text, cut to its first 40 characters. */
		type: (text: string) => {
			code.value = typedJobCode(text)
		},
		/** The settings change that remembers the job code, none when no pattern uses it. */
		remembered: (): Partial<Settings> => (needed.value ? { moveJobCodes: addJobCode(settings().moveJobCodes, code.value) } : {}),
	}
}
