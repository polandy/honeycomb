// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from './listing.ts'
import type { PairingSettings, Picture } from './pairing.ts'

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
