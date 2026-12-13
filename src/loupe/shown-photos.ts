import type { Picture } from '../logic/pairing.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureId } from '../logic/picture-id.ts'

import { shallowRef, watch } from 'vue'
import { positionFileId } from '../logic/resume-position.ts'

/** The photos the loupe showed since the folder set opened, in memory only, never stored (BROWSE-003.23). */
export function useShownPhotos(current: () => Picture<{ readonly fileId: PictureId }> | undefined, scope: () => string | null) {
	const seen = new Set<PictureId>()
	// Bumped on every change, as the set itself is not reactive.
	const version = shallowRef(0)
	/** Notes the picture as shown. */
	function note(picture: Picture<{ readonly fileId: PictureId }> | undefined) {
		if (picture !== undefined && !seen.has(positionFileId(picture))) {
			seen.add(positionFileId(picture))
			version.value++
		}
	}
	// Another folder set starts afresh with the photo on screen.
	watch(scope, () => {
		seen.clear()
		version.value++
		note(current())
	})
	watch(current, note, { immediate: true })
	return {
		/** Whether the loupe showed the picture since the folder set opened. */
		has: (picture: Picture<{ readonly fileId: PictureId }>): boolean => version.value >= 0 && seen.has(positionFileId(picture)),
	}
}
