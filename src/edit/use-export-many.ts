// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditContext } from './edit-context.ts'
import type { ExportOrigin } from './export-job.ts'
import type { ExportOptions } from './use-export.ts'

import { computed, reactive, shallowRef } from 'vue'
import { offeredSizes } from '../logic/edit/export-size.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { selectionText } from './export-many-text.ts'
import { sortOut } from './export-run.ts'
import { useExportTarget } from './export-target.ts'
import { EXPORT_DEFAULTS } from './use-export.ts'

/** The sizes for several photos: those of the largest photo there can be, as a smaller one is exported at its own. */
export const MANY_SIZES = offeredSizes({ width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER }, null, { edge: Infinity, area: Infinity }).map(({ id }) => id)

/** The dialog for several photos: one folder and one set of options for the job (EDIT-008.16). */
export function useExportMany(context: Pick<EditContext, 'app' | 'exportFolder' | 'exportJob'>, origin: ExportOrigin) {
	const pictures = shallowRef<readonly Picture<SourceEntry>[] | null>(null)
	const options = reactive<{ -readonly [K in keyof Omit<ExportOptions, 'name'>]: ExportOptions[K] }>({ ...EXPORT_DEFAULTS })
	const place = useExportTarget(context)
	const sorted = computed(() => sortOut(pictures.value ?? [], origin.mayWrite))

	/** Closes the dialog; the job goes on without it. */
	function close() {
		place.end()
		pictures.value = null
	}

	return {
		/** What the dialog exports, null while it is closed. */
		pictures,
		options,
		folder: place.folder,
		setFolder: place.pick,
		/** What the folder picker needs. */
		folders: { list: context.app.listFolders, create: context.app.createFolder },
		/** How many photos there are and what is left out. */
		summary: computed(() => selectionText(sorted.value.photos.length, sorted.value.skipped.map(({ reason }) => reason))),
		/** Opens the dialog with the defaults; does nothing without a photo to export. */
		open: (chosen: readonly Picture<SourceEntry>[]) => {
			const [first] = sortOut(chosen, origin.mayWrite).photos
			if (first !== undefined) {
				Object.assign(options, EXPORT_DEFAULTS)
				pictures.value = chosen
				place.start(first)
			}
		},
		set: (change: Partial<Omit<ExportOptions, 'name'>>) => void Object.assign(options, change),
		/** Starts the job and closes the dialog. */
		run: () => {
			if (pictures.value !== null) {
				fireAndLog(context.exportJob.start(pictures.value, { ...options, folder: place.folder.value }, origin), 'export the selection')
				close()
			}
		},
		close,
	}
}
