// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowseAddress } from '../logic/browse-address.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { CullLocation } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { HistoryApi } from '../shared/browser-location.ts'

import { nextTick, watch } from 'vue'
import { addsHistoryEntry, pageHash, parseBrowseHash } from '../logic/browse-address.ts'
import { parseLocation } from '../logic/cull-location.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** What the address follows: the open folder set, its view and the picture of the open loupe. */
export interface LocatedCull {
	readonly folderSet: () => FolderSet | null
	readonly pageView: () => PageView
	readonly shownFileId: () => PictureId | null
	/** True while the folders list covers the cull, so the address names none. */
	readonly hidden?: () => boolean
	/** Whether the Browse tree can open the folder, so the address may name it (BROWSE-006.12). */
	readonly browsable?: (path: string) => boolean
	/** Whether a folder set is on its way to open (BROWSE-006.16). */
	readonly opening?: () => boolean
}

/** What opening the place an address names does. */
export interface LocationRestore {
	/** Opens the cull of a `#cull=` address. */
	readonly cull: (location: CullLocation) => Promise<void>
	/** Opens the folder of a Browse address, or *Browse* as its navigation entry does for one that cannot be read (BROWSE-006.8). */
	readonly browse: (address: BrowseAddress | null) => Promise<void>
}

/** The address of the cull as it stands. */
const locatedHash = (cull: LocatedCull) => pageHash(cull.hidden?.() === true ? null : cull.folderSet(), cull.pageView(), cull.shownFileId(), cull.browsable)

/** Writes the hash: a new history entry when another folder of *Browse* opens, else in place (BROWSE-006). */
function writeAddress(api: HistoryApi, hash: string) {
	if (addsHistoryEntry(api.read(), hash)) {
		api.push(hash)
	} else {
		api.write(hash)
	}
}

/** Opens what the address names, then keeps the address on the open cull; the returned restore does the same for a history entry. */
export function useCullLocation(api: HistoryApi, cull: LocatedCull, restore: LocationRestore) {
	/** The restore on its way, null while the address follows the cull. */
	let running: symbol | null = null
	/** The folder set open at the end of a restore whose entry is not settled yet. */
	let unsettled: { readonly folderSet: FolderSet | null } | null = null

	/** Settles the restored entry: names in place the folder that stayed, or adds the one chosen meanwhile; waits while that one still opens (BROWSE-006.15, .16). */
	function settle(end: { readonly folderSet: FolderSet | null }) {
		const stayed = cull.folderSet() === end.folderSet
		if (stayed && cull.opening?.() === true) {
			return
		}
		unsettled = null
		if (stayed) {
			api.write(locatedHash(cull))
		} else {
			writeAddress(api, locatedHash(cull))
		}
	}

	/** Runs `open` while the address stays the entry's, then settles the entry, unless a later restore took over (BROWSE-006.14). */
	async function restoring(open: () => Promise<void>) {
		const run = Symbol()
		running = run
		unsettled = null
		try {
			await open()
		} finally {
			// The opened folder renders first, so its own changes add no entry.
			await nextTick()
			if (running === run) {
				running = null
				unsettled = { folderSet: cull.folderSet() }
				settle(unsettled)
			}
		}
	}

	const restoreEntry = {
		cull: (location: CullLocation) => fireAndLog(restoring(() => restore.cull(location)), 'Could not open the cull the address names'),
		browse: (address: BrowseAddress | null) => fireAndLog(restoring(() => restore.browse(address)), 'Could not open the folder the address names'),
		/** True from the start of a restore to its end. */
		running: () => running !== null,
	}

	// After the render, so the view the Browse tree puts back over an opened set is written, not the Cull it reset to.
	watch([() => locatedHash(cull), () => cull.opening?.() ?? false], ([hash], [previous]) => {
		if (running !== null) {
			return
		}
		if (unsettled !== null) {
			settle(unsettled)
		} else if (hash !== previous) {
			writeAddress(api, hash)
		}
	}, { flush: 'post' })

	const hash = api.read()
	const browse = parseBrowseHash(hash)
	const named = parseLocation(hash)
	if (browse.kind !== 'none') {
		restoreEntry.browse(browse.kind === 'address' ? browse.address : null)
	} else if (named !== null) {
		restoreEntry.cull(named)
	} else {
		writeAddress(api, locatedHash(cull))
	}
	return restoreEntry
}
