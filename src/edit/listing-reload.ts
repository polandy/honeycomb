// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditContext } from './edit-context.ts'

import { shallowRef, watch } from 'vue'

/** The grid whose listing shows the copies. */
export interface ListingOrigin {
	/** Whether a file in the folder is in the listing on the screen, which then shows the copies. */
	readonly isListed: (folder: string) => boolean
	/** Whether pictures are being selected, which another listing would end. */
	readonly isSelecting: () => boolean
}

/** Reads the listing again for the folders told to it, once no picture is selected and no edit is open (EDIT-008.16). */
export function useListingReload({ app, open }: { readonly app: Pick<EditContext['app'], 'reloadFolder'>, readonly open: EditContext['open'] }) {
	/** Every folder changed since the listing was last read. */
	const changed = shallowRef<readonly { readonly folder: string, readonly origin: ListingOrigin }[]>([])

	// A new listing ends the selection and closes an edit, so it waits for both.
	watch(() => changed.value.length > 0 && open.value === null && !changed.value.some(({ origin }) => origin.isSelecting()), (isDue) => {
		if (isDue) {
			const isShown = changed.value.some(({ folder, origin }) => origin.isListed(folder))
			changed.value = []
			if (isShown) {
				app.reloadFolder()
			}
		}
	})

	return (folder: string, origin: ListingOrigin): void => {
		changed.value = [...changed.value, { folder, origin }]
	}
}
