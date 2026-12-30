// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LocatedSearch } from '../cull/cull-location-flow.ts'
import type { RecentOpener } from '../folders/recent-flow.ts'
import type { BrowseAddress, SearchAddress } from '../logic/browse-address.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { NavigationTarget } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { ListedAccess } from '../logic/writability.ts'
import type { HistoryApi } from '../shared/browser-location.ts'

import { watch } from 'vue'
import { useCullLocation } from '../cull/cull-location-flow.ts'
import { parseTarget } from '../logic/cull-location.ts'
import { folderSetKey } from '../logic/folder-set.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** What opening a folder set uses of the cull, the *Recent* list and the resume flow. */
export interface FolderSetOpeningCull {
	readonly folderSet: () => FolderSet | null
	/** The file the loupe shows, null while it is closed. */
	readonly shownFileId: () => PictureId | null
	/** The view of the page, written into a Browse address. */
	readonly pageView: () => PageView
	/** Opens the folder of a Browse address, or *Browse* as its navigation entry does for null, and names the folder set it asked to open (BROWSE-006.7, .8, .16). */
	readonly openBrowse: (address: BrowseAddress | null) => Promise<FolderSet | null>
	/** Shows the search of a search address, and names the folder set under it (BROWSE-006.17). */
	readonly openSearch?: (address: SearchAddress) => Promise<FolderSet | null>
	/** Puts shown search results aside or closes the search before the address opens a folder set (BROWSE-006.5, .6). */
	readonly leaveResults?: () => void
	/** The search whose results the address names while they show. */
	readonly search?: LocatedSearch
	/** True while the folders list covers the cull. */
	readonly hidden?: () => boolean
	/** Whether another screen, such as the folders list or a page, covers the cull. */
	readonly away?: () => boolean
	/** Whether the Browse tree can open the folder, so the address may name it (BROWSE-006.12). */
	readonly browsable?: (path: string) => boolean
	/** Whether a folder set is on its way to open (BROWSE-006.16). */
	readonly opening?: () => boolean
	readonly open: (set: FolderSet, entries: ListingEntry[], access: ListedAccess) => void
	/** Lists the folder set, opens its cull and then calls `opened`. */
	readonly list: (set: FolderSet, openCull: RecentOpener['open'], opened: () => void) => Promise<void>
	readonly openPosition: (position: ResumePosition, opener: RecentOpener) => Promise<void>
	/** Decides the steps of the open cull that wait for a sidecar read, before another cull replaces it (XMP-008.24). */
	readonly settleSteps: () => Promise<void>
	readonly offer: () => void
	readonly resumeAt: (fileId: PictureId) => void
	readonly resume: () => void
	/** Puts the open cull in the Cull view, its filters kept where it already is (BROWSE-002.14). */
	readonly showCull: () => void
	/** Closes the folder picker and the folders home before the loupe resumes. */
	readonly leave: () => void
	/** Opens what a page of its own asked for in the address (APP-001.26). */
	readonly choose: (target: NavigationTarget) => void
}

/** Opens folder sets: confirmed, listed again, from *Recent* and from the page address. */
export function useFolderSetOpening(location: HistoryApi, cull: FolderSetOpeningCull) {
	/** The folder set to list again once no other screen covers its grid. */
	let stale: FolderSet | null = null

	/** Opens the cull of a listing, which is newer than any reload that waits. */
	const open: FolderSetOpeningCull['open'] = (set, entries, access) => {
		stale = null
		cull.open(set, entries, access)
	}

	/** Opens the confirmed folder set and offers its resume position. */
	function openFolderSet(set: FolderSet, entries: ListingEntry[], access: ListedAccess) {
		open(set, entries, access)
		cull.offer()
	}

	/** Opens the folder set confirmed in the picker once the steps of the open cull are decided. */
	function confirm(set: FolderSet, entries: ListingEntry[], access: ListedAccess) {
		fireAndLog(cull.settleSteps().then(() => openFolderSet(set, entries, access)), 'Could not open the confirmed folder set')
	}

	/** Lists the folder set and opens it, the loupe at the picture when one is given and still there (DECISIONS-002.17, .18). */
	async function openAt(set: FolderSet, fileId: PictureId | null) {
		await cull.list(set, fileId === null ? openFolderSet : open, () => fileId !== null && cull.resumeAt(fileId))
	}

	/** Whether another screen covers the grid, or a folder set on its way to open, which a reload would abort. */
	const covered = () => cull.away?.() === true || cull.opening?.() === true

	/** Lists the open folder set again, keeping the loupe's picture (DECISIONS-002.18); with `inPlace` it never leaves another screen for the grid, but waits until that closes (DELETE-002.46). */
	function reload(inPlace = false) {
		const shown = cull.folderSet()
		if (inPlace && covered()) {
			stale = shown
		} else if (shown !== null) {
			fireAndLog(openAt(shown, cull.shownFileId()), 'Could not open the picture of the address')
		}
	}
	watch(covered, (still) => {
		const shown = cull.folderSet()
		if (!still && stale !== null && shown !== null && folderSetKey(stale) === folderSetKey(shown)) {
			// Cleared first: a listing that fails is not tried again.
			stale = null
			reload()
		}
	})

	/** Opens a folder set under *Recent* at its resume position. */
	function openRecent(position: ResumePosition) {
		fireAndLog(cull.openPosition(position, { open, resumeAt: cull.resumeAt, resumeOpen: () => {
			cull.showCull()
			cull.leave()
			cull.resume()
		} }), 'Could not open the recent folder set')
	}

	const target = parseTarget(location.read())
	if (target !== null) {
		cull.choose(target)
	}
	const located = { folderSet: cull.folderSet, pageView: cull.pageView, shownFileId: cull.shownFileId, ...(cull.hidden === undefined ? {} : { hidden: cull.hidden }), ...(cull.browsable === undefined ? {} : { browsable: cull.browsable }), ...(cull.opening === undefined ? {} : { opening: cull.opening }), ...(cull.search === undefined ? {} : { search: cull.search }) }
	const restoreEntry = useCullLocation(location, located, { cull: ({ folderSet, fileId }) => {
		cull.leaveResults?.()
		return openAt(folderSet, fileId)
	}, browse: (address) => {
		cull.leaveResults?.()
		return cull.openBrowse(address)
	}, ...(cull.openSearch === undefined ? {} : { search: cull.openSearch }) })

	return { confirm, openAt, reload, openRecent, restoreEntry }
}
