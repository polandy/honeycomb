// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScopeChoice } from '../logic/lookalike-group.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'

import { ref, shallowRef } from 'vue'
import { parseScopeChoice, scopeChoiceValue } from '../logic/lookalike-group.ts'
import { readStored, writeStored } from '../shared/browser-storage.ts'

/** Where the device keeps the scope chips of the group view (LOUPE-005.10). */
export const LOOKALIKE_SCOPE_KEY = 'honeycomb.lookalikeScope'

/** The group view of the loupe: the photo it is open on and the scope chips the device remembers (LOUPE-005.6, .10). */
export function useLookalikeGroup<P>(storage: BrowserStorage) {
	const photo = shallowRef<P | null>(null)
	const scope = ref<ScopeChoice>(parseScopeChoice(readStored(storage, LOOKALIKE_SCOPE_KEY)))
	return {
		photo,
		scope,
		/** Opens the group on `picture`. */
		open: (picture: P) => void (photo.value = picture),
		/** Goes back to the photo. */
		close: () => void (photo.value = null),
		/** Switches the scope and keeps it for the next visit. */
		setScope(choice: ScopeChoice): void {
			scope.value = choice
			writeStored(storage, LOOKALIKE_SCOPE_KEY, scopeChoiceValue(choice))
		},
	}
}
