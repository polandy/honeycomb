// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Folder, PairingExtensions } from '../api/index.ts'
import type { SearchPage, SearchPageRequest } from '../api/search.ts'
import type { ListEntries } from '../folders/folder-count.ts'
import type { FolderDoneApi } from '../folders/folder-done.ts'
import type { LibraryApi } from '../folders/folders.ts'
import type { ResumeApi } from '../folders/resume.ts'
import type { ImmichAlbumDoneApi } from '../immich/immich-album-done.ts'
import type { ImmichAlbumsApi } from '../immich/immich-album-list.ts'
import type { ImmichCopyApi } from '../immich/immich-copy.ts'
import type { ImmichCullApi } from '../immich/immich-picture-source.ts'
import type { ImmichPositionApi } from '../immich/immich-resume.ts'
import type { ImmichApi } from '../immich/immich-source.ts'
import type { ImmichWriteApi } from '../immich/immich-write.ts'
import type { HistoryApi } from '../shared/browser-location.ts'
import type { LibraryRawsApi } from '../trash/library-raws-flow.ts'
import type { LibraryRejectsApi } from '../trash/library-rejects-flow.ts'
import type { DeleteJobApi } from './app-delete-job.ts'

import { immichCopy, immichCopyCheck, immichCopyFacts, immichRemove, immichRestore } from '../api/immich-copy.ts'
import { listEntries as apiListEntries, listFolders as apiListFolders, checkLibraryRoot, immichAlbumDone, immichAlbums, immichAlbumsDoneTally, immichAlbumSummary, immichAssets, immichCounts, immichImageUrl, immichReopenAlbum, immichStatus, immichWrite, immichWriteCandidates, immichWriteCheck, keepFolderRaws, listImmichConnections, listLibraryFolders, listRaws, listRejects, loadPositions, markFolderDone, markFoldersDone, reopenFolder, reopenFolders, restorePictures, saveImmichDecisions, saveImmichPosition, savePosition, scanLibrary } from '../api/index.ts'
import { rejectsRunApi } from '../api/rejects-run.ts'
import { searchPage } from '../api/search.ts'
import { lookupEmbeddedXmp, saveSidecars } from '../api/sidecars.ts'
import { saveFlags } from '../cull/flags-api.ts'
import { browserLocation } from '../shared/browser-location.ts'

/** The seams of the sources: the folders, the library, *Recent*, the page address and Immich. */
export interface SourceSeams {
	listFolders?: (path: string, extensions?: PairingExtensions) => Promise<Folder[]>
	listEntries?: ListEntries
	/** One page of a search (SEARCH-004). */
	searchPage?: (request: SearchPageRequest, signal: AbortSignal) => Promise<SearchPage>
	positions?: ResumeApi
	/** The library roots' folder list (FOLDERS-005). */
	library?: LibraryApi & FolderDoneApi
	/** The rejects of the library, their trash and restore, and the rescue's flag save (DELETE-005). */
	rejects?: LibraryRejectsApi & DeleteJobApi
	/** The RAWs to decide of the library, their Keep RAW and *Keep all RAWs* (DELETE-006). */
	raws?: LibraryRawsApi
	/** The page address, which keeps the folder and the picture across a browser reload. */
	location?: HistoryApi
	/** The user's Immich connections and their status (IMMICH-001). */
	immich?: ImmichApi
	/** An Immich connection's pages, counts, decisions and images (IMMICH-002, IMMICH-003). */
	immichCull?: ImmichCullApi
	/** An Immich connection's albums and their numbers (IMMICH-005). */
	immichAlbums?: ImmichAlbumsApi & ImmichAlbumDoneApi
	/** Where the connections' positions are read and saved (IMMICH-003.14). */
	immichPositions?: ImmichPositionApi
	/** What *Write to Immich* checks and writes (IMMICH-004). */
	immichWrite?: ImmichWriteApi
	/** What the move to Nextcloud reads, checks and copies (IMMICH-008). */
	immichCopy?: ImmichCopyApi
}

/** The source seams the app uses in production. */
export const SOURCE_SEAMS = {
	listFolders: apiListFolders,
	listEntries: apiListEntries,
	searchPage,
	positions: () => ({ loadPositions, savePosition }),
	library: () => ({ listLibraryFolders, checkLibraryRoot, scanLibrary, markFolderDone, reopenFolder, markFoldersDone, reopenFolders }),
	raws: (): LibraryRawsApi => ({ list: (root, folder, subfolders) => listRaws(root, folder, subfolders), saveFlags: (items) => saveFlags(items), keepRaws: keepFolderRaws }),
	rejects: (): LibraryRejectsApi & DeleteJobApi => ({ list: (root, folder, subfolders) => listRejects(root, folder, subfolders), run: rejectsRunApi, restore: (pictures) => restorePictures(pictures), saveFlags: (items) => saveFlags(items) }),
	location: () => browserLocation,
	immich: () => ({ listConnections: listImmichConnections, status: immichStatus }),
	immichCull: () => ({ assets: immichAssets, counts: immichCounts, saveDecisions: saveImmichDecisions, imageUrl: immichImageUrl }),
	immichAlbums: () => ({ albums: immichAlbums, summary: immichAlbumSummary, done: immichAlbumDone, reopen: immichReopenAlbum, tally: immichAlbumsDoneTally }),
	immichPositions: () => ({ loadPositions, savePosition: saveImmichPosition }),
	immichWrite: () => ({ candidates: immichWriteCandidates, check: immichWriteCheck, write: immichWrite, imageUrl: immichImageUrl }),
	immichCopy: (): ImmichCopyApi => ({ facts: immichCopyFacts, check: immichCopyCheck, copy: immichCopy, lookupEmbeddedXmp, saveSidecars: (items) => saveSidecars(items), writeCheck: immichWriteCheck, remove: immichRemove, restore: immichRestore }),
}
