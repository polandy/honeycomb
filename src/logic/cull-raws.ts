// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from './decision.ts'
import type { ListingEntry } from './listing.ts'
import type { Picture } from './pairing.ts'

import { rawFilesOf, rawRemoval } from './raw-removal.ts'

/** What the user decides about the RAWs when the cull ends: remove them, keep them all, or decide later (FOLDERS-008.26). */
export const RAW_CHOICE = { remove: 'remove', keep: 'keep', later: 'later' } as const

/** One choice of `RAW_CHOICE`. */
export type RawChoice = typeof RAW_CHOICE[keyof typeof RAW_CHOICE]

/** What *Remove RAWs* would take of the folder set and what stays (FOLDERS-008.26). */
export interface CullRaws {
	/** The pairs that lose their RAW: no Keep RAW, not rejected. */
	readonly removable: readonly Picture<ListingEntry>[]
	readonly photos: number
	readonly files: number
	readonly bytes: number
	/** Pairs marked Keep RAW, which stay. */
	readonly kept: number
	/** RAW-only photos, which stay. */
	readonly rawOnly: number
	/** Rejected pairs, which stay until they are deleted. */
	readonly rejected: number
}

/** The removable pairs of the folder set, counted from the open cull; a Keep RAW pair is never among them. */
export function cullRaws(pictures: readonly Picture<ListingEntry>[], decisionOf: (picture: Picture<ListingEntry>) => Decision): CullRaws {
	const { removed, kept, rejected } = rawRemoval(pictures, decisionOf)
	const files = removed.flatMap(rawFilesOf)
	return {
		removable: removed,
		photos: removed.length,
		files: files.length,
		bytes: files.reduce((sum, file) => sum + file.entry.size, 0),
		kept: kept.length,
		rawOnly: pictures.filter((picture) => picture.raw !== null && picture.rendered === null).length,
		rejected,
	}
}

/** Whether the card shows the RAW section: only a folder with a RAW to remove (FOLDERS-008.31). */
export function offersRaws(raws: CullRaws): boolean {
	return raws.photos > 0
}

/** Whether the primary button waits for a choice: a section is shown and none is made (FOLDERS-008.27). */
export function rawsChoiceMissing(offered: boolean, choice: RawChoice | null): boolean {
	return offered && choice === null
}
