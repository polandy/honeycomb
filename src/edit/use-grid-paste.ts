// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Writability } from '../logic/writability.ts'
import type { PasteTarget } from './paste-job.ts'

import { computed } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { noneEditableText, nothingCopiedText, nothingSelectedText, pasteRunningText } from './copy-text.ts'
import { useEditContext } from './edit-context.ts'
import { skipReason } from './paste-edit.ts'

const WRITABLE: Writability = 'writable'

/** The grid's selection a paste goes onto. */
interface PastedGrid extends Pick<PasteTarget, 'note'> {
	/** The selected pictures in the order of the view. */
	readonly selected: () => readonly Picture<SourceEntry>[]
	readonly writabilityOf: (picture: Picture<SourceEntry>) => Writability
	/** Whether the shown pictures allow editing at all. */
	readonly offers: () => boolean
}

/** *Paste settings* of the grid's selection (EDIT-006.12). */
export function useGridPaste({ selected, writabilityOf, offers, note }: PastedGrid) {
	const context = useEditContext()
	const mayWrite = (picture: Picture<SourceEntry>) => writabilityOf(picture) === WRITABLE
	/** Why it cannot run, null when it can. */
	const blocked = computed(() => {
		if (selected().length === 0) {
			return nothingSelectedText()
		}
		if (context === null || context.clipboard.clip.value === null) {
			return nothingCopiedText()
		}
		if (context.pasteJob.active.value) {
			return pasteRunningText()
		}
		return selected().every((picture) => skipReason(picture, mayWrite) !== null) ? noneEditableText() : null
	})
	return {
		offered: computed(() => context !== null && offers()),
		blocked,
		start: () => {
			const clip = context?.clipboard.clip.value ?? null
			if (context !== null && clip !== null && blocked.value === null) {
				fireAndLog(context.pasteJob.start(selected(), clip, { mayWrite, note }), 'paste settings onto the selection')
			}
		},
	}
}
