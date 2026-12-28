// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry, SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { Writability } from '../logic/writability.ts'

import { computed, watch } from 'vue'
import { focusKeeper } from './copy-focus.ts'
import { nothingSelectedText } from './copy-text.ts'
import { useEditContext } from './edit-context.ts'
import { exportRunningText, noneExportableText } from './export-many-text.ts'
import { sortOut } from './export-run.ts'
import { isListedFolder } from './export-target.ts'
import { useExportMany } from './use-export-many.ts'
import { useExport } from './use-export.ts'

const WRITABLE: Writability = 'writable'
const SELECTION_BAR = '.selection-bar'

/** The grid whose selection is exported. */
interface ExportedGrid extends Omit<Parameters<typeof useExport>[0], 'context' | 'isListed' | 'listAgain'> {
	/** The selected pictures in the order of the view. */
	readonly selected: () => readonly Picture<SourceEntry>[]
	/** The pictures of the open folder set. */
	readonly listed: () => readonly Picture<ListingEntry>[]
	readonly isSelecting: () => boolean
	readonly writabilityOf: (picture: Picture<SourceEntry>) => Writability
	/** Whether the shown pictures allow editing at all. */
	readonly offers: () => boolean
}

/** *Export* of the grid's selection: one photo in the ordinary dialog, several as a job (EDIT-008.16). */
export function useGridExport({ selected, listed, isSelecting, writabilityOf, offers, ...seams }: ExportedGrid) {
	const context = useEditContext()
	const mayWrite = (picture: Picture<SourceEntry>) => writabilityOf(picture) === WRITABLE
	const isListed = (folder: string) => isListedFolder(listed(), folder)
	const origin = { mayWrite, isListed, isSelecting }
	const one = context === null ? null : useExport({ ...seams, context, isListed, listAgain: (folder) => context.exportJob.listAgain(folder, origin) })
	const many = context === null ? null : useExportMany(context, origin)
	let giveFocusBack = (): void => undefined

	/** Why it cannot run, null when it can. */
	const blocked = computed(() => {
		if (selected().length === 0) {
			return nothingSelectedText()
		}
		if (sortOut(selected(), mayWrite).photos.length === 0) {
			return noneExportableText()
		}
		return selected().length > 1 && context?.exportJob.active.value === true ? exportRunningText() : null
	})

	/** Opens the dialog for the selection. */
	function start() {
		if (one === null || many === null || blocked.value !== null) {
			return
		}
		giveFocusBack = focusKeeper(() => document.querySelector<HTMLElement>(SELECTION_BAR))
		const [first] = sortOut(selected(), mayWrite).photos
		if (selected().length === 1) {
			one.open(first!)
		} else {
			many.open(selected())
		}
	}

	const isOpen = computed(() => (one?.picture.value ?? many?.pictures.value ?? null) !== null)
	watch(isOpen, (open) => !open && giveFocusBack())

	return {
		/** What the selection bar takes. */
		bar: computed(() => ({ exportOffered: context !== null && offers(), exportBlocked: blocked.value, onExport: start })),
		/** The dialog for one photo, null while it is closed. */
		one: computed(() => (one?.picture.value === null ? null : one)),
		/** The dialog for several, null while it is closed. */
		many: computed(() => (many?.pictures.value === null ? null : many)),
	}
}
