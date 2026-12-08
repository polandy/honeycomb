// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowseAddress } from '../logic/browse-address.ts'
import type { CullLocation } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'

import { onScopeDispose } from 'vue'
import { parseBrowseHash } from '../logic/browse-address.ts'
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
	/** Opens the folder a Browse address names, or *Browse* as its navigation entry does for one that cannot be read (BROWSE-006). */
	readonly enterBrowse: (address: BrowseAddress | null) => void
}

/** Follows an address change: leaves the open cull for an address that names none, e.g. by the back button (XMP-008.23), and opens the cull or folder a new address names (DECISIONS-002.20, BROWSE-006). */
export function useCullBack(options: CullBackOptions) {
	const stop = options.listen(() => {
		const current = options.current()
		const browse = parseBrowseHash(options.hash())
		const named = parseLocation(options.hash())
		if (browse.kind === 'ignored') {
			options.enterBrowse(null)
		} else if (browse.kind === 'address') {
			const { path, subfolders } = browse.address
			if (current === null || folderSetKey(current) !== folderSetKey({ paths: [path], subfolders })) {
				options.enterBrowse(browse.address)
			}
		} else if (named === null) {
			if (current !== null) {
				options.leave(options.stay)
			}
		} else if (current === null || folderSetKey(current) !== folderSetKey(named.folderSet)) {
			options.enter(named)
		}
	})
	onScopeDispose(stop, true)
}
