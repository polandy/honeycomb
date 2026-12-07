// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderListing } from './folder-list.ts'

/** The rows the list shows first and adds each time its end comes near (FOLDERS-007.30). */
export const ROW_WINDOW_STEP = 40

/** How many rows the listing holds across its sections and groups. */
export function listingSize(listing: FolderListing): number {
	return listing.sections.reduce((sum, section) => sum + section.groups.reduce((rows, group) => rows + group.rows.length, 0), 0)
}

/** The listing cut to its first `count` rows; a section keeps the count of all its rows, a group without rows left goes. */
export function windowListing(listing: FolderListing, count: number): FolderListing {
	let left = count
	const sections = listing.sections.flatMap((section) => {
		const groups = section.groups.flatMap((group) => {
			const rows = group.rows.slice(0, Math.max(0, left))
			left -= rows.length
			return rows.length === 0 ? [] : [rows.length === group.rows.length ? group : { ...group, rows }]
		})
		return groups.length === 0 ? [] : [{ ...section, groups }]
	})
	return { ...listing, sections }
}
