// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'

import { memberIds } from '../logic/pairing.ts'
import { pictureIndex } from '../logic/picture-index.ts'

/** Whether a file id belongs to the open listing. */
type Listed = (fileId: PictureId) => boolean

/** The search results the cull decides beside its open folders; the open listing wins for a photo in both (SEARCH-005). */
export function useAdoptedResults() {
	let adopted: readonly Picture<ListingEntry>[] = []
	let index: ReadonlyMap<PictureId, Picture<ListingEntry>> = new Map()

	/** Takes the results neither adopted nor listed yet and returns them. */
	function add(results: readonly Picture<ListingEntry>[], listed: Listed): readonly Picture<ListingEntry>[] {
		const fresh = results.filter((picture) => memberIds(picture).every((fileId) => !index.has(fileId) && !listed(fileId)))
		if (fresh.length > 0) {
			adopted = [...adopted, ...fresh]
			index = pictureIndex(adopted)
		}
		return fresh
	}

	/** Drops the results a new listing holds and returns the rest, which keep their decisions (SEARCH-005.8). */
	function keep(listed: Listed): readonly Picture<ListingEntry>[] {
		adopted = adopted.filter((picture) => !memberIds(picture).some(listed))
		index = pictureIndex(adopted)
		return adopted
	}

	return {
		add,
		keep,
		/** The adopted result a file id belongs to, or undefined. */
		pictureOf: (fileId: PictureId) => index.get(fileId),
		/** The file ids of the adopted results. */
		ids: () => index.keys(),
	}
}
