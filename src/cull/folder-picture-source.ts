// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderCountsQuery, FolderPage, ListEntries } from '../folders/folder-count.ts'
import type { FolderSetCount } from '../logic/cull.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { PictureSource } from '../logic/picture-source.ts'
import type { FlagAnswer, FlagApi, FlagItem } from './flags-api.ts'

import { folderListing } from '../folders/folder-count.ts'
import { EVERYTHING } from '../logic/opened-source.ts'

/** The types of a cull of Nextcloud folders: one page with every ticked folder's listing, counted client side. */
export interface FolderShape {
	readonly entry: Pick<ListingEntry, 'fileId' | 'mtime'>
	readonly page: FolderPage
	readonly listQuery: FolderSet
	readonly countsQuery: FolderCountsQuery
	readonly counts: FolderSetCount
	readonly row: FlagItem
	readonly saved: FlagAnswer
}

/** The server calls a folder source is built on. */
export interface FolderPictureApi {
	readonly listEntries: ListEntries
	readonly imageUrl: ImageUrlFor
	readonly saveFlags: FlagApi['save']
}

/** The Nextcloud folders as a picture source: listed in one page, paired and counted in the browser, every capability (ADR 0058). */
export function folderPictureSource(api: FolderPictureApi): PictureSource<FolderShape> {
	return {
		capabilities: EVERYTHING,
		...folderListing(api.listEntries),
		imageUrl: (entry, size) => api.imageUrl(entry.fileId, size, entry.mtime),
		decide: (rows, options) => api.saveFlags(rows, options),
	}
}

/** The grid's image URL call answered by the folder source. */
export function folderImageUrl(source: Pick<PictureSource<FolderShape>, 'imageUrl'>): ImageUrlFor {
	return (fileId, size, mtime) => source.imageUrl({ fileId, mtime }, size)
}
