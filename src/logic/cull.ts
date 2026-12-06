// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from './folder-set.ts'
import type { ListingEntry } from './listing.ts'
import type { PairingSettings, Picture } from './pairing.ts'
import type { FolderAccess, ListedAccess } from './writability.ts'

import { splitFolder } from './file-name.ts'
import { summarise } from './folder-set.ts'
import { imageMember } from './image-tiers.ts'
import { mergeListings } from './listing.ts'
import { pairPictures, pictureMembers } from './pairing.ts'
import { captureTime, PICTURE_CAP } from './picture-order.ts'

/** One folder's listing as the listing endpoint returns it (ADR 0009). */
export interface Listing {
	readonly entries: readonly ListingEntry[]
	/** Whether the server's picture cap left pictures out. */
	readonly truncated: boolean
	/** The pictures of the folder before the cap; the entries hold fewer when `truncated`. */
	readonly total?: number
	/** The folders of the listing with the user's permissions on each (LISTING-001.19). */
	readonly folders?: readonly FolderAccess[]
}

/** What the picker reports for the ticked folders; `truncated` when the server's picture cap left some out, `omitted` how many. */
export interface FolderSetCount {
	readonly entries: ListingEntry[]
	readonly pictures: number
	readonly folders: number
	readonly firstFolder: string | null
	readonly truncated: boolean
	readonly omitted: number
	readonly access: ListedAccess
}

/** The earliest `PICTURE_CAP` pictures by capture time, ties by folder and name, in their own order. */
function cutToCap(pictures: readonly Picture<ListingEntry>[]): Picture<ListingEntry>[] {
	const earliest = [...pictures].sort((a, b) => captureTime(a) - captureTime(b) || (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0) || (a.baseName < b.baseName ? -1 : a.baseName > b.baseName ? 1 : 0)).slice(0, PICTURE_CAP)
	const kept = new Set(earliest)
	return pictures.filter((picture) => kept.has(picture))
}

/** The merged entries of the listings, cut at the picture cap as one set, and how many pictures in how many folders they make. */
export function countFolderSet(listings: readonly Listing[], settings: PairingSettings): FolderSetCount {
	const mergedEntries = mergeListings(listings.map((listing) => listing.entries))
	const merged = pairPictures(mergedEntries, settings)
	const cut = merged.length > PICTURE_CAP
	const pictures = cut ? cutToCap(merged) : merged
	const entries = cut ? pictures.flatMap((picture) => [...pictureMembers(picture), ...picture.sidecars]) : mergedEntries
	const { folders } = summarise(pictures)
	const serverOmitted = listings.reduce((sum, listing) => sum + (listing.truncated ? Math.max(0, (listing.total ?? 0) - pairPictures(listing.entries, settings).length) : 0), 0)
	const omitted = serverOmitted + merged.length - pictures.length
	const access: ListedAccess = {
		...(omitted > 0 ? { omitted } : {}),
		folders: listings.flatMap((listing) => listing.folders ?? []).filter((folder, index, all) => all.findIndex((other) => other.path === folder.path) === index),
	}
	return { entries, pictures: pictures.length, folders, firstFolder: pictures[0]?.folder ?? null, truncated: omitted > 0 || listings.some((listing) => listing.truncated), omitted, access }
}

/** A folder's name in the grid: relative to the one folder picked with its subfolders, else its own name. */
export function folderLabel(folder: string, set: FolderSet): string {
	const root = set.paths.length === 1 && set.subfolders ? set.paths[0]! : null
	return root !== null && folder.startsWith(`${root}/`) ? folder.slice(root.length + 1) : splitFolder(folder).name
}

/** The members whose previews to warm, in the pictures' order. */
export function warmMembers(pictures: readonly Picture<ListingEntry>[]): ListingEntry[] {
	return pictures.map(imageMember)
}
