// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ShallowRef } from 'vue'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { nextTick } from 'vue'

/** What a folder step needs from the page. */
export interface FolderStepOptions {
	/** Opens the neighbouring folder of the tree; false when there is none. */
	step(direction: 1 | -1): Promise<boolean>
	readonly loupe: ShallowRef<{ pictures: readonly Picture<ListingEntry>[], index: number } | null>
	/** The grid's pictures of the open folder. */
	view(): readonly Picture<ListingEntry>[]
}

/** Steps to the previous or next folder; an open loupe lands on its first photo going forward and its last going back (BROWSE-003). */
export function useFolderStep(options: FolderStepOptions) {
	return async function stepFolder(direction: 1 | -1): Promise<void> {
		const inLoupe = options.loupe.value !== null
		if (!(await options.step(direction))) {
			return
		}
		await nextTick()
		if (inLoupe) {
			const pictures = options.view()
			options.loupe.value = pictures.length === 0 ? null : { pictures, index: direction === 1 ? 0 : pictures.length - 1 }
		}
	}
}
