// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { useEditContext } from './edit-context.ts'

/** The edit a small picture shows; its `edit` is null while it is known to exist but not read yet. */
interface ThumbEdit {
	readonly edit: EditWrite | null
}

/** Tells how a small picture of a photo shows: with its edit, or null for the plain preview; always null on a page without editing. */
export function useThumbEdits(): (picture: Picture<SourceEntry>) => ThumbEdit | null {
	const context = useEditContext()
	return (picture) => {
		if (context === null) {
			return null
		}
		const edit = context.edits.editOf(picture)
		return edit !== null || context.edits.isExpected(picture) ? { edit } : null
	}
}
