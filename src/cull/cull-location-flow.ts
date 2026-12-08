// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowseAddress } from '../logic/browse-address.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { CullLocation } from '../logic/cull-location.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { HistoryApi } from '../shared/browser-location.ts'

import { watch } from 'vue'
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

/** Opens the cull or the folder the address names, then keeps the address on the open cull. */
export function useCullLocation(api: HistoryApi, cull: LocatedCull, restore: LocationRestore) {
	// After the render, so the view the Browse tree puts back over an opened set is written, not the Cull it reset to.
	const follow = () => watch(() => locatedHash(cull), (hash) => writeAddress(api, hash), { immediate: true, flush: 'post' })
	const hash = api.read()
	const browse = parseBrowseHash(hash)
	const named = parseLocation(hash)
	if (browse.kind !== 'none') {
		fireAndLog(restore.browse(browse.kind === 'address' ? browse.address : null).finally(follow), 'Could not open the folder the address names')
	} else if (named === null) {
		follow()
	} else {
		fireAndLog(restore.cull(named).finally(follow), 'Could not open the cull the address names')
	}
}
