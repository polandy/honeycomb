// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { PictureId } from '../logic/picture-id.ts'
import type { XmpCacheRow } from '../logic/xmp-cache.ts'
import type { StatedEdit } from './picture-edits.ts'

import { computed } from 'vue'
import { editOfCache } from '../logic/edit/cached-edit.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { isListingPicture } from '../logic/listing.ts'
import { pictureState } from '../logic/xmp-cache.ts'
import { inOrientation } from '../logic/xmp/edit-merge.ts'

/** Where the cached edits come from. */
interface CachedEditSource {
	/** The XMP cache's rows by file id. */
	readonly rows: () => ReadonlyMap<number, XmpCacheRow>
	/** The picture with its sidecars as honeycomb last saved them. */
	readonly current: (picture: Picture<ListingEntry>) => Picture<ListingEntry>
	/** The EXIF orientation the picture is shown in. */
	readonly orientationOf: (picture: Picture<SourceEntry>) => number
}

/** A read edit with what it was read for. */
interface Read extends StatedEdit {
	readonly width: number | null
	readonly height: number | null
	readonly orientation: number
}

const RENDERED = { kind: 'rendered' } as const
/** The orientation in which a photo shows as it is stored. */
const AS_STORED = 1

/** The edit a cached text states, its crop on the photo as shown; null without a listed size. */
function editOf({ text, width, height, orientation }: Omit<Read, 'edit'>): StatedEdit['edit'] {
	if (width === null || height === null) {
		return null
	}
	const size = { width, height }
	const read = editOfCache(text, size, RENDERED)
	return read === null ? null : inOrientation({ settings: read.settings, size, source: RENDERED, orientation: AS_STORED }, orientation)
}

/** The edits the XMP cache's rows state, each read once per text, size and orientation (EDIT-001.16). */
export function useCachedEdits({ rows, current, orientationOf }: CachedEditSource): (picture: Picture<SourceEntry>) => StatedEdit | null {
	const isAnyStated = computed(() => [...rows().values()].some((row) => row.edit !== null))
	const known = new Map<PictureId, Read>()

	return (picture) => {
		// Without an edit in the folder set no picture's sidecars are looked at.
		const text = isAnyStated.value && isListingPicture(picture) ? pictureState(current(picture), rows()).edit : null
		if (text === null) {
			return null
		}
		const { fileId, width, height } = imageMember(picture)
		const asked = { text, width, height, orientation: orientationOf(picture) }
		const before = known.get(fileId)
		if (before !== undefined && before.text === text && before.width === width && before.height === height && before.orientation === asked.orientation) {
			return before
		}
		const read = { ...asked, edit: editOf(asked) }
		known.set(fileId, read)
		return read
	}
}
