// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { ToastAction } from '../shared/toast.ts'

import { computed, watch } from 'vue'
import { focusKeeper } from './copy-focus.ts'
import { EDIT_SCREEN, useEditContext } from './edit-context.ts'
import { isListedFolder } from './export-target.ts'
import { useExport } from './use-export.ts'

/** The loupe whose shown photo is exported. */
interface ExportedLoupe {
	readonly shown: () => { readonly pictures: readonly Picture<ListingEntry>[], readonly index: number } | null
	readonly mayEdit: (picture: Picture<ListingEntry>) => boolean
	/** The loupe's element, null while it is closed. */
	readonly element: () => HTMLElement | null
	readonly say: (text: string, action?: ToastAction | null) => void
}

const LOUPE = '.photo-loupe'

/** The export of the loupe's photo, from the loupe and from Edit over it, with one dialog for both (EDIT-008.1). */
export function useLoupeExport({ shown, mayEdit, element, say }: ExportedLoupe) {
	const context = useEditContext()
	const exporting = context === null ? null : useExport({ context, say, isListed: (folder) => isListedFolder(shown()?.pictures ?? [], folder) })
	/** Whether Edit is open over the loupe. */
	const isEditing = () => context !== null && context.open.value !== null
	let giveFocusBack = (): void => undefined

	/** Opens the dialog on the shown photo; false where Edit is not offered. */
	function open(): boolean {
		const now = shown()
		const picture = now?.pictures[now.index]
		if (exporting === null || picture === undefined || !mayEdit(picture)) {
			return false
		}
		if (exporting.picture.value === null) {
			giveFocusBack = focusKeeper(() => (isEditing() ? document.querySelector<HTMLElement>(EDIT_SCREEN) : element()))
			exporting.open(picture)
		}
		return true
	}

	watch(() => exporting?.picture.value ?? null, (picture) => picture === null && giveFocusBack())
	// The loupe takes its dialog along.
	watch(() => shown() === null, (isGone) => isGone && exporting?.close())

	return {
		/** What the dialog shows, null while it is closed. */
		dialog: computed(() => (exporting === null || exporting.picture.value === null ? null : { exporting, container: isEditing() ? EDIT_SCREEN : LOUPE })),
		open,
	}
}
