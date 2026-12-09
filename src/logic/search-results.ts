// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { PairingSettings, Picture } from './pairing.ts'
import type { FolderAccess, ListedAccess } from './writability.ts'

import { pairPictures } from './pairing.ts'

/** A found photo with its files, as a search page answers it. */
export interface FoundFiles {
	readonly files: readonly ListingEntry[]
}

/** Pairs the found photos into pictures in their walk order; a match pairs once, so appending keeps the earlier pictures (SEARCH-003.2). */
export function resultPairing() {
	let paired = new WeakMap<FoundFiles, Picture<ListingEntry>[]>()
	let pairedWith: PairingSettings | null = null
	return (matches: readonly FoundFiles[], settings: PairingSettings): Picture<ListingEntry>[] => {
		if (settings !== pairedWith) {
			paired = new WeakMap()
			pairedWith = settings
		}
		return matches.flatMap((match) => {
			let pictures = paired.get(match)
			if (pictures === undefined) {
				pictures = pairPictures(match.files, settings)
				paired.set(match, pictures)
			}
			return pictures
		})
	}
}

/** The permissions of the results' folders, each once in walk order, which gate a decision on a result as in its folder (SEARCH-005.4). */
export function resultAccess(matches: readonly { readonly folder: string, readonly permissions: number }[]): ListedAccess {
	const folders = new Map<string, FolderAccess>()
	for (const { folder, permissions } of matches) {
		if (!folders.has(folder)) {
			folders.set(folder, { path: folder, permissions })
		}
	}
	return { folders: [...folders.values()] }
}
