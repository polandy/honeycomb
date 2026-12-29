// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowseAddress, SearchAddress } from '../logic/browse-address.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { CullLocation } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { HistoryApi } from '../shared/browser-location.ts'

import { nextTick, watch } from 'vue'
import { addsHistoryEntry, HASH_KIND, pageHash, parseBrowseHash, searchHash } from '../logic/browse-address.ts'
import { parseLocation } from '../logic/cull-location.ts'
import { folderSetKey } from '../logic/folder-set.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** What the address reads of the search and tells it (BROWSE-006.2, .6). */
export interface LocatedSearch {
	/** What the address of the shown results names, null while they do not show. */
	readonly address: () => SearchAddress | null
	/** Whether the results stay behind a folder opened from them. */
	readonly aside: () => boolean
	/** The shown history entry now holds the results' address, or another one. */
	readonly written: (results: boolean) => void
}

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
	/** The search whose results take the folder's place in the address. */
	readonly search?: LocatedSearch
}

/** What opening the place an address names does. */
export interface LocationRestore {
	/** Opens the cull of a `#cull=` address. */
	readonly cull: (location: CullLocation) => Promise<void>
	/** Opens the folder of a Browse address, or *Browse* as its navigation entry does for one that cannot be read (BROWSE-006.8); names the folder set it asked to open. */
	readonly browse: (address: BrowseAddress | null) => Promise<FolderSet | null>
	/** Shows the search of a search address over a folder, and names the open folder set (BROWSE-006.17). */
	readonly search?: (address: SearchAddress) => Promise<FolderSet | null>
}

/** What tells whose folder is open once a restore ended: the set open before it and the one it asked to open. */
interface EndedRestore {
	readonly before: FolderSet | null
	readonly target: FolderSet | null
}

/** The address of the page as it stands: the shown results', else the cull's. */
function locatedHash(cull: LocatedCull): string {
	const hidden = cull.hidden?.() === true
	const search = hidden ? null : cull.search?.address() ?? null
	return search === null ? pageHash(hidden ? null : cull.folderSet(), cull.pageView(), cull.shownFileId(), cull.browsable) : searchHash(search)
}

const namesSearch = (hash: string) => parseBrowseHash(hash).kind === HASH_KIND.SEARCH

/** Opens what the address names, then keeps the address on the open cull; the returned restore does the same for a history entry. */
export function useCullLocation(api: HistoryApi, cull: LocatedCull, restore: LocationRestore) {
	/** The restore on its way, null while the address follows the cull. */
	let running: symbol | null = null
	/** A restore that ended without its entry settled. */
	let unsettled: EndedRestore | null = null
	/** The folder set open when a folder was opened from the results, while their entry waits for that folder; null when none is owed. */
	let owed: { readonly before: FolderSet | null } | null = null

	/** The entry a search was added as, and the address it was added after. */
	let added: { readonly entry: number, readonly after: string } | null = null
	/** The entry of a closed search that repeats the folder before it, which the next search takes. */
	let vacated: number | null = null

	/** Writes the address of the page over the shown entry. */
	function replace() {
		const hash = locatedHash(cull)
		if (namesSearch(api.read()) && added?.entry === api.entry() && added.after === hash) {
			vacated = added.entry
		}
		api.write(hash)
		cull.search?.written(namesSearch(hash))
	}

	/** Adds a history entry for the address. */
	function add(hash: string) {
		const after = api.read()
		api.push(hash)
		vacated = null
		if (namesSearch(hash)) {
			added = { entry: api.entry(), after }
			cull.search?.written(true)
		}
	}

	/** Writes the address of the page: a new history entry for another folder or the first results, else in place (BROWSE-006). */
	function follow() {
		const hash = locatedHash(cull)
		if (addsHistoryEntry(api.read(), hash, cull.search?.aside()) && !(namesSearch(hash) && vacated === api.entry())) {
			add(hash)
		} else {
			replace()
		}
	}

	/** Settles the restored entry: names in place the folder it opened or the one that stayed, else adds the one chosen meanwhile; waits while that one still opens (BROWSE-006.15, .16). */
	function settle({ before, target }: EndedRestore) {
		const open = cull.folderSet()
		const stayed = open === before
		if (stayed && cull.opening?.() === true) {
			return
		}
		unsettled = null
		if (open === null && namesSearch(api.read())) {
			// Nothing opened under the search, so a reload can try its address again.
			return
		}
		const restored = open !== null && target !== null && folderSetKey(open) === folderSetKey(target)
		if (stayed || restored) {
			replace()
		} else {
			follow()
		}
	}

	/** Runs `open` while the address stays the entry's, then settles the entry, unless a later restore took over (BROWSE-006.14). */
	async function restoring(open: () => Promise<FolderSet | null>) {
		const run = Symbol()
		running = run
		unsettled = null
		owed = null
		const before = cull.folderSet()
		let target: FolderSet | null = null
		try {
			target = await open()
		} finally {
			// The opened folder renders first, so its own changes add no entry.
			await nextTick()
			if (running === run) {
				running = null
				unsettled = { before, target }
				settle(unsettled)
			}
		}
	}

	const restoreEntry = {
		cull: (location: CullLocation) => fireAndLog(restoring(() => restore.cull(location).then(() => location.folderSet)), 'Could not open the cull the address names'),
		browse: (address: BrowseAddress | null) => fireAndLog(restoring(() => restore.browse(address)), 'Could not open the folder the address names'),
		search: (address: SearchAddress) => fireAndLog(restoring(async () => restore.search?.(address) ?? null), 'Could not open the search the address names'),
		/** Puts the page's own address back after the user stayed (BROWSE-006.9). */
		putBack: replace,
		/** True from the start of a restore until its entry is settled. */
		running: () => running !== null || unsettled !== null,
	}

	// After the render, so the view the Browse tree puts back over an opened set is written, not the Cull it reset to.
	watch([() => locatedHash(cull), () => cull.opening?.() ?? false], ([hash], [previous]) => {
		if (running !== null) {
			return
		}
		if (unsettled !== null) {
			settle(unsettled)
		} else if (cull.search?.aside() === true && cull.opening?.() === true && namesSearch(api.read())) {
			owed ??= { before: cull.folderSet() }
		} else if (owed !== null || hash !== previous) {
			// A folder that could not be opened leaves the one before, which adds no entry.
			const stayed = owed !== null && owed.before === cull.folderSet()
			owed = null
			if (stayed) {
				replace()
			} else {
				follow()
			}
		}
	}, { flush: 'post' })

	const hash = api.read()
	const browse = parseBrowseHash(hash)
	const named = parseLocation(hash)
	if (browse.kind === HASH_KIND.SEARCH) {
		restoreEntry.search(browse.search)
	} else if (browse.kind !== HASH_KIND.NONE) {
		restoreEntry.browse(browse.kind === HASH_KIND.ADDRESS ? browse.address : null)
	} else if (named !== null) {
		restoreEntry.cull(named)
	} else {
		follow()
	}
	return restoreEntry
}
