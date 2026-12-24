// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { DisplayTurn } from '../logic/orientation.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { reactive, watch } from 'vue'
import { orientedSize } from '../logic/edit/geometry.ts'
import { frameOf } from '../logic/edit/reference.ts'
import { isListingPicture } from '../logic/listing.ts'
import { displayTurn } from '../logic/orientation.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { useEditContext } from './edit-context.ts'

/** How a view shows an edited photo. */
interface ShownEdit {
	/** The edit, null while it is known to exist but not read yet. */
	readonly edit: EditWrite | null
	/** The part of the photo the crop keeps, in pixels before the user's later turn; null with the edit. */
	readonly frame: { readonly width: number, readonly height: number } | null
	/** The user's turn since the edit was read; null with the edit. */
	readonly turn: DisplayTurn | null
	readonly cropped: boolean
}

/** The edits a view draws in place of its photos, read for the `visible` ones as they change; none on a page without editing. */
export function useShownEdits(visible: () => readonly Picture<SourceEntry>[]) {
	const context = useEditContext()
	/** The edits this browser could not draw, whose photos show without them. */
	const undrawn = reactive(new Set<EditWrite>())

	/** How the picture shows, null for one without an edit. */
	function of(picture: Picture<SourceEntry>): ShownEdit | null {
		if (context === null) {
			return null
		}
		const edit = context.edits.editOf(picture)
		if (edit === null || edit.settings === null) {
			return context.edits.isExpected(picture) ? { edit: null, frame: null, turn: null, cropped: false } : null
		}
		if (undrawn.has(edit)) {
			return null
		}
		const { w, h } = frameOf(edit.settings.crop, orientedSize(edit.size, edit.orientation))
		return { edit, frame: { width: w, height: h }, turn: displayTurn(context.photos.orientationOf(picture), edit.orientation), cropped: edit.settings.crop !== null }
	}

	watch(visible, (pictures) => {
		if (context !== null) {
			pictures.filter(isListingPicture).forEach((picture) => fireAndLog(context.edits.load(picture), 'read the edit of a shown photo'))
		}
	}, { immediate: true })

	return {
		of,
		/** Shows the edit's photo without it from now on. */
		giveUp: (edit: EditWrite) => void undrawn.add(edit),
	}
}
