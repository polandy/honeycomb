// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CullLocation } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'

import { onScopeDispose } from 'vue'
import { parseLocation } from '../logic/cull-location.ts'
import { folderSetKey } from '../logic/folder-set.ts'

/** What an address change needs: where it is heard, the address, the open cull, and what leaving, staying and entering do. */
export interface CullBackOptions {
	/** Runs `run` on each address change until the returned stop is called. */
	readonly listen: (run: () => void) => () => void
	readonly hash: () => string
	/** The folder set of the cull that covers the folders list, null when none does. */
	readonly current: () => FolderSet | null
	/** Leaves the cull; `stay` puts the address back when the user cancels. */
	readonly leave: (stay: () => void) => void
	readonly stay: () => void
	/** Opens the cull the new address names. */
	readonly enter: (location: CullLocation) => void
}

/** Follows an address change: leaves the open cull for an address that names none, e.g. by the back button (XMP-008.23), and opens the cull a new address names (DECISIONS-002.20). */
export function useCullBack(options: CullBackOptions) {
	const stop = options.listen(() => {
		const current = options.current()
		const named = parseLocation(options.hash())
		if (named === null) {
			if (current !== null) {
				options.leave(options.stay)
			}
		} else if (current === null || folderSetKey(current) !== folderSetKey(named.folderSet)) {
			options.enter(named)
		}
	})
	onScopeDispose(stop, true)
}
