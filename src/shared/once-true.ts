// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { watch } from 'vue'

/** Resolves once the condition holds, at once when it does already. */
export async function onceTrue(condition: () => boolean): Promise<void> {
	if (condition()) {
		return
	}
	await new Promise<void>((resolve) => {
		const stop = watch(condition, () => {
			stop()
			resolve()
		})
	})
}
