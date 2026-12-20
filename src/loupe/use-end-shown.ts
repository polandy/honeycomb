// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { ref, watch } from 'vue'
import { samePictures } from '../logic/loupe-pictures.ts'

/** Whether the end card shows over the last photo; paging, another folder or other pictures hide it (LOUPE-001.37). */
export function useEndShown(index: () => number, folder: () => string | undefined, pictures: () => readonly Picture<SourceEntry>[]) {
	const endShown = ref(false)
	// The folder's name, not the object: its counts update while the card shows.
	watch([index, folder], () => void (endShown.value = false))
	// The list is rebuilt on every recompute; only other pictures hide the card.
	watch(pictures, (after, before) => void (samePictures(before, after) || (endShown.value = false)))
	return endShown
}
