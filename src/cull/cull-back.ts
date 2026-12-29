// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowseAddress, SearchAddress } from '../logic/browse-address.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { CullLocation } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'

import { onScopeDispose } from 'vue'
import { HASH_KIND, parseBrowseHash } from '../logic/browse-address.ts'
import { CULL_VIEW } from '../logic/browse-preset.ts'
import { parseLocation } from '../logic/cull-location.ts'
import { folderSetKey } from '../logic/folder-set.ts'

/** What an address change needs: where it is heard, the address, the open cull, and what leaving, staying and entering do. */
export interface CullBackOptions {
	/** Runs `run` on each address change until the returned stop is called. */
	readonly listen: (run: () => void) => () => void
	readonly hash: () => string
	/** The folder set of the cull that covers the folders list, null when none does. */
	readonly current: () => FolderSet | null
	/** Whether an entry is still being restored or another folder is on its way, so the open cull is not the one the page is going to (BROWSE-006.6, .14). */
	readonly restoring: () => boolean
	/** Leaves the cull; `stay` puts the address back when the user cancels. */
	readonly leave: (stay: () => void) => void
	readonly stay: () => void
	/** Opens the cull the new address names. */
	readonly enter: (location: CullLocation) => void
	/** Opens the folder a Browse address names, or *Browse* as its navigation entry does for one that cannot be read (BROWSE-006). */
	readonly enterBrowse: (address: BrowseAddress | null) => void
	/** Shows the open folder for an address of its own, whose search results may cover it (BROWSE-006.5). */
	readonly reenter: (address: Pick<BrowseAddress, 'fileId'>) => void
	/** Shows the search a search address names (BROWSE-006.6). */
	readonly enterSearch: (address: SearchAddress) => void
	/** Switches the open folder set to the view an address of it names (DECISIONS-002.28). */
	readonly show?: (view: PageView) => void
}

/** Follows an address change: leaves the open cull for an address that names none, e.g. by the back button (XMP-008.23), and opens the cull or folder a new address names (DECISIONS-002.20, BROWSE-006). */
export function useCullBack(options: CullBackOptions) {
	const stop = options.listen(() => {
		const current = options.current()
		const isOpen = (set: FolderSet) => current !== null && !options.restoring() && folderSetKey(current) === folderSetKey(set)
		const browse = parseBrowseHash(options.hash())
		const named = parseLocation(options.hash())
		if (browse.kind === HASH_KIND.IGNORED) {
			options.enterBrowse(null)
		} else if (browse.kind === HASH_KIND.SEARCH) {
			options.enterSearch(browse.search)
		} else if (browse.kind === HASH_KIND.ADDRESS) {
			const { path, subfolders } = browse.address
			if (isOpen({ paths: [path], subfolders })) {
				options.reenter(browse.address)
				options.show?.(browse.address.view)
			} else {
				options.enterBrowse(browse.address)
			}
		} else if (named === null) {
			if (current !== null) {
				options.leave(options.stay)
			}
		} else if (isOpen(named.folderSet)) {
			options.reenter(named)
			options.show?.(CULL_VIEW)
		} else {
			options.enter(named)
		}
	})
	onScopeDispose(stop, true)
}
