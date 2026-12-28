// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderNames } from '../logic/edit/export-name.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditContext } from './edit-context.ts'

import { computed, ref, shallowRef, watch } from 'vue'
import { errorCodeOf, EXPORT_FAILURE, FOLDER_NOT_READABLE } from '../api/index.ts'
import { exportNameError, freeName, pairsWithRaw } from '../logic/edit/export-name.ts'
import { splitFolder } from '../logic/file-name.ts'
import { imageMember } from '../logic/image-tiers.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { logger } from '../shared/logger.ts'
import { readFolderNames } from './export-folder-names.ts'
import { nameOfRawText, takenNameText } from './export-text.ts'

/** Where a copy goes. */
export const EXPORT_TARGET = { FOLDER: 'folder', DOWNLOAD: 'download' } as const
type ExportTarget = typeof EXPORT_TARGET[keyof typeof EXPORT_TARGET]

const ROOT = '/'
/** Follows a choice at once, so a name never shows the note of the folder before. */
export const AT_ONCE = { flush: 'sync' } as const
/** The answers that say a folder is no target any more. */
const UNUSABLE: ReadonlySet<string | null> = new Set([EXPORT_FAILURE.FOLDER_NOT_FOUND, FOLDER_NOT_READABLE])

/** The folder a picture lies in. */
function folderOfPicture(picture: Picture<ListingEntry>): string {
	return splitFolder(imageMember(picture).path).parent || ROOT
}

/** Whether the listing of the pictures shows a file in the folder: one of theirs lies there, or in several folders around it. */
export function isListedFolder(pictures: readonly Picture<ListingEntry>[], folder: string): boolean {
	const folders = [...new Set(pictures.map(folderOfPicture))]
	if (folders.length < 2) {
		return folders[0] === folder
	}
	const [first, ...others] = folders.map((path) => path.split(ROOT))
	const end = first!.findIndex((name, at) => others.some((names) => names[at] !== name))
	const shared = first!.slice(0, end === -1 ? undefined : end).join(ROOT)
	return folders.includes(folder) || folder.startsWith(shared + ROOT)
}

/** The target of the open export, its folder and the names that folder holds (EDIT-008.5, .15). */
export function useExportTarget({ app, exportFolder }: Pick<EditContext, 'app' | 'exportFolder'>) {
	const target = ref<ExportTarget>(EXPORT_TARGET.FOLDER)
	const own = ref<string | null>(null)
	const picked = ref<string | null>(null)
	const isLastGone = ref(false)
	const names = shallowRef<FolderNames | null>(null)
	const folder = computed(() => picked.value ?? (isLastGone.value ? null : exportFolder.folder.value) ?? own.value ?? ROOT)
	let stopLoad = new AbortController()

	/** Reads the names in the folder; a last folder that is gone gives way to the photo's own. */
	async function loadNames(path: string) {
		const { signal } = stopLoad
		try {
			const read = await readFolderNames(app, path, signal)
			if (!signal.aborted) {
				names.value = read
			}
		} catch (error) {
			if (signal.aborted) {
				return
			}
			logger.warn('Could not read the names in the export folder', { error })
			isLastGone.value ||= picked.value === null && UNUSABLE.has(errorCodeOf(error))
		}
	}

	/** Forgets the names and reads those of the folder that is the target now. */
	function refresh() {
		stopLoad.abort()
		stopLoad = new AbortController()
		names.value = null
		if (own.value !== null && target.value === EXPORT_TARGET.FOLDER) {
			fireAndLog(loadNames(folder.value), 'read the names in the export folder')
		}
	}
	watch([own, target, folder], refresh, AT_ONCE)

	return {
		target,
		folder,
		/** Starts with the defaults for a photo. */
		start: (picture: Picture<ListingEntry>) => {
			picked.value = null
			isLastGone.value = false
			target.value = EXPORT_TARGET.FOLDER
			own.value = folderOfPicture(picture)
		},
		/** Ends with the dialog. */
		end: () => {
			own.value = null
		},
		pick: (path: string) => {
			picked.value = path
		},
		refresh,
		/** Why the name is refused in this folder, null while it is not or the names are not known (EDIT-008.18). */
		nameProblem: (name: string): string | null => (names.value !== null && pairsWithRaw(name, names.value) ? nameOfRawText(name) : null),
		/** The default name, with a counter where it is a RAW's. */
		automaticName: (name: string): string => (names.value !== null && pairsWithRaw(name, names.value) ? freeName(name, names.value.taken, names.value.raws) : name),
		/** What the dialog says when the folder holds the name already, null while it does not or is not known. */
		takenNote: (name: string): string | null => {
			if (names.value === null || exportNameError(name) !== null || pairsWithRaw(name, names.value)) {
				return null
			}
			const free = freeName(name, names.value.taken, names.value.raws)
			return free === name ? null : takenNameText(name, free)
		},
	}
}
