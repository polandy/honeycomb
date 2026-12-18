// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { FolderDeleteApi, FolderDeleteContext } from '../folders/folder-delete-flow.ts'
import type { QueuedPicture } from '../logic/delete-queue.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { FreshCheckApi } from '../shared/fresh-check-run.ts'
import type { LibraryRawsApi } from '../trash/library-raws-flow.ts'
import type { LibraryRejectsApi } from '../trash/library-rejects-flow.ts'

import { SERVER_FOLDER_DELETE_API, useFolderDelete } from '../folders/folder-delete-flow.ts'
import { DEFAULT_PAIRING_SETTINGS } from '../logic/pairing.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { freshCheck } from '../shared/fresh-check-run.ts'
import { useLibraryRaws } from '../trash/library-raws-flow.ts'
import { useLibraryRejects } from '../trash/library-rejects-flow.ts'

/** What the clean-ups of the *Library* screen need of the page. */
export interface LibraryCleanupContext {
	readonly toastError: (message: string) => void
	readonly start: (pictures: QueuedPicture[], names: ReadonlyMap<number, string>) => Promise<void>
	readonly refresh: () => Promise<void>
	/** The folder listing the fresh check reads again before a JPEG sidecar is seeded (DELETE-003.12). */
	readonly listing: FreshCheckApi
	readonly seed: (picture: Picture<ListingEntry>, path: string, source: ListingEntry) => Promise<boolean>
	/** The toasts and the trash bin of *Delete folder…* (DELETE-007). */
	readonly toast: FolderDeleteContext['toast']
	readonly openTrashBin: () => void
}

/** The flows of *Delete rejected…* and *Remove RAWs…* on the *Library* screen, both handing their pictures to the one background delete (DELETE-005, DELETE-006), and of *Delete folder…* (DELETE-007). */
export function useLibraryCleanup(rejectsApi: LibraryRejectsApi, rawsApi: LibraryRawsApi, context: LibraryCleanupContext, folderApi: FolderDeleteApi = SERVER_FOLDER_DELETE_API) {
	const rejects = useLibraryRejects(rejectsApi, { toastError: context.toastError, startDelete: (pictures, names) => fireAndLog(context.start(pictures, names), 'Could not delete the rejected photos') })
	// The listing pairs by honeycomb's default, as the server does; read-only folders never reach the run.
	const check = freshCheck(context.listing, { pairing: () => DEFAULT_PAIRING_SETTINGS, writable: () => true, seedSidecar: context.seed })
	const raws = useLibraryRaws(rawsApi, {
		toastError: context.toastError,
		check,
		startDelete: (pictures, names) => fireAndLog(context.start(pictures, names), 'Could not remove the RAWs'),
		refresh: () => fireAndLog(context.refresh(), 'Could not refresh the folders after Keep all RAWs'),
	})
	const folderDelete = useFolderDelete(folderApi, { toast: context.toast, refresh: context.refresh, openTrashBin: context.openTrashBin })
	return { rejects, raws, folderDelete }
}
