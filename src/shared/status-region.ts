// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'

import { readonly, ref } from 'vue'

/** The app's one polite status region: its last message and a serial that changes with each announcement. */
export interface StatusRegionState {
	readonly message: Readonly<Ref<string>>
	readonly serial: Readonly<Ref<number>>
	readonly announce: (text: string) => void
}

/** A status region state; the same text announced twice counts twice, so it is read again (APP-005.6). */
export function useStatusRegion(): StatusRegionState {
	const message = ref('')
	const serial = ref(0)
	return {
		message: readonly(message),
		serial: readonly(serial),
		announce: (text) => {
			message.value = text
			serial.value++
		},
	}
}

/** The region `AppLayout` renders, shared by the whole app like the unexpected-error toast. */
export const statusRegion = useStatusRegion()
