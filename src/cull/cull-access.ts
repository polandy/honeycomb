// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { FolderAccess, ListedAccess, LockedPicture, WriteContext } from '../logic/writability.ts'

import { computed, shallowRef } from 'vue'
import { folderAccess, NO_ACCESS, splitLocks, writability } from '../logic/writability.ts'

/** Whether the open cull may write each picture's sidecars, and the gate a step passes before it decides (XMP-008). */
export function useCullAccess() {
	const access = shallowRef<ListedAccess>(NO_ACCESS)
	/** The access of the search results' folders, kept across opens; the open listing's wins (SEARCH-005.4). */
	const adopted = shallowRef<ReadonlyMap<string, FolderAccess>>(new Map())
	const folders = computed(() => folderAccess([...adopted.value.values(), ...access.value.folders]))
	// the pictures the latest step left locked, until its toast takes them
	let skipped: readonly LockedPicture[] = []
	const context = (): WriteContext => ({ folders: folders.value })

	/** Whether a decision on the picture is written to its sidecars, or why not. */
	const writabilityOf = (picture: Picture<SourceEntry>) => writability(picture, context())

	/** Takes the access of newly opened folders. */
	function open(listed: ListedAccess) {
		access.value = listed
	}

	/** Adds the access of a section's folders listed into the open cull (BROWSE-005). */
	function add(listed: ListedAccess) {
		access.value = { folders: [...access.value.folders, ...listed.folders] }
	}

	/** Adds the access of the search results' folders. */
	function adopt(listed: ListedAccess) {
		adopted.value = new Map([...adopted.value, ...folderAccess(listed.folders)])
	}

	/** Takes the step on the rateable pictures and keeps the locked ones for its toast (XMP-008.14). `required` locked takes nothing. */
	function gate<S>(chosen: readonly Picture<ListingEntry>[], step: (writable: readonly Picture<ListingEntry>[]) => S | null, required?: Picture<ListingEntry>): S | null {
		const split = splitLocks(chosen, context())
		const requiredLock = split.locked.find(({ picture }) => picture === required)
		skipped = requiredLock === undefined ? split.locked : [requiredLock]
		return requiredLock === undefined && split.writable.length > 0 ? step(split.writable) : null
	}

	/** The pictures the latest step left locked, once. */
	function takeSkipped(): readonly LockedPicture[] {
		const taken = skipped
		skipped = []
		return taken
	}

	return { writabilityOf, open, add, adopt, gate, takeSkipped }
}
