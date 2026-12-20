// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ShallowRef } from 'vue'
import type { DuplicatesCleanup } from '../duplicates/cleanup-job.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { toRaw } from 'vue'
import { followReplaced } from '../logic/trash-report.ts'

/** What the loupe's group view removes copies with (LOUPE-005). */
export interface LoupeRemovalContext {
	readonly cleanup: DuplicatesCleanup | null
	/** Opens *Selection folders* on a locked copy's folder; null while the module is removed (ADR 0104). */
	readonly openSelectionFolder: ((folder: { folderId: number, path: string }) => void) | null
	readonly takeOut: (fileIds: ReadonlySet<number>) => void
}

/** The pictures the loupe pages and the one it shows. */
type LoupeShown = { readonly pictures: readonly Picture<ListingEntry>[], readonly index: number } | null

/** Takes trashed files out of the open cull and lets the loupe follow, as a delete does (LOUPE-005.24). */
export function takeOutOfCull(
	cull: { readonly removeFiles: (fileIds: ReadonlySet<number>) => ReadonlyMap<Picture<ListingEntry>, Picture<ListingEntry> | null> },
	loupe: ShallowRef<LoupeShown>,
): (fileIds: ReadonlySet<number>) => void {
	return (fileIds) => {
		const replaced = cull.removeFiles(fileIds)
		const shown = toRaw(loupe.value)
		if (shown !== null && replaced.size > 0) {
			loupe.value = followReplaced(shown.pictures, shown.index, replaced)
		}
	}
}
