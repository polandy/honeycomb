// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../../../src/logic/listing.ts'
import type { Picture } from '../../../src/logic/pairing.ts'

import { listingEntry, picturesOf } from '../logic/listing-entries.ts'

/** `count` pictures of a RAW, a JPEG and a shared sidecar each, with file ids 3i+1, 3i+2 and 3i+3. */
export function pairedPictures(count: number): Picture<ListingEntry>[] {
	const entries = Array.from({ length: count }, (_, index) => {
		const name = `/Scale/IMG_${index}`
		const first = 3 * index + 1
		return [listingEntry(first, `${name}.NEF`), listingEntry(first + 1, `${name}.jpg`), listingEntry(first + 2, `${name}.xmp`)]
	}).flat()
	return picturesOf(entries)
}
