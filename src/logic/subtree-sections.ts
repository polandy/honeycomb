// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { FolderNode } from './folder-hierarchy.ts'
import type { FolderRow } from './folder-row.ts'
import type { FolderMode } from './pairing.ts'
import type { Filters } from './picture-filter.ts'
import type { FolderGroup } from './picture-order.ts'

import { scopeSums, subtreeRows } from './folder-hierarchy.ts'
import { activeFilterCount } from './picture-filter.ts'
import { PICTURE_CAP } from './picture-order.ts'

/** How far a section's folder is listed. */
export type SectionState = 'waiting' | 'listing' | 'listed' | 'failed'

/** One folder of a large subtree with its summary (BROWSE-005). */
export interface SubtreeSection {
	readonly row: FolderRow
	readonly state: SectionState
}

/** A section as the grid lays it out: the photos it holds room for until its folder is listed. */
export interface GridSection {
	readonly folder: string
	readonly pending: number
	readonly state: SectionState
}

/** What the sections not listed add to the toolbar's numbers. */
export interface SubtreeCounts {
	readonly photos: number
	readonly decided: number
	readonly flags: Readonly<Record<Flag, number>>
	/** The photos the grid will show of them, 0 while `partial`. */
	readonly shown: number
	/** Whether a filter other than the flags needs their photos, so the shown count is a lower bound. */
	readonly partial: boolean
}

/** The toolbar's numbers of the listed photos. */
export interface ListedNumbers {
	readonly flags: Readonly<Record<Flag, number>>
	readonly decided: number
	readonly total: number
	readonly shown: number
}

/** The sections listed at a time. */
const LISTING_AT_ONCE = 2

/** Every folder with photos of the subtree, in the grid's folder order, none listed yet. */
export function subtreeSections(node: FolderNode, compareNames: (a: string, b: string) => number): SubtreeSection[] {
	return subtreeRows(node)
		.filter((row) => row.photos > 0)
		.sort((a, b) => compareNames(a.path, b.path))
		.map((row) => ({ row, state: 'waiting' }))
}

/** Whether the subtree lists by section: over the picture limit with its subfolders, RAW and JPEG in the same folder. */
export function isSectioned(node: FolderNode, subfolders: boolean, folderMode: FolderMode): boolean {
	return subfolders && folderMode.kind === 'same-folder' && scopeSums(node, true).photos > PICTURE_CAP
}

/** The waiting sections to list now, nearest first, as many as the sections listing leave room for. */
export function sectionsToList(sections: readonly SubtreeSection[], near: readonly string[]): string[] {
	const room = LISTING_AT_ONCE - sections.filter((section) => section.state === 'listing').length
	const waiting = new Set(sections.filter((section) => section.state === 'waiting').map((section) => section.row.path))
	return [...new Set(near)].filter((path) => waiting.has(path)).slice(0, Math.max(0, room))
}

/** The sections with the one at `path` in `state`. */
export function withState(sections: readonly SubtreeSection[], path: string, state: SectionState): readonly SubtreeSection[] {
	return sections.some((section) => section.row.path === path)
		? sections.map((section) => (section.row.path === path ? { ...section, state } : section))
		: sections
}

/** Whether a filter other than the flags narrows the grid. */
const otherFilter = (filters: Filters) => activeFilterCount(filters, filters.flags) > 0

/** The summary's photos of each flag. */
const flagsOf = (row: FolderRow): Record<Flag, number> => ({ picked: row.picked, unflagged: row.undecided, rejected: row.rejected })

/** The photos a section holds room for until it is listed: those of the pressed flags, every one with none pressed or under another filter, at most the limit. */
export function pendingPhotos(section: SubtreeSection, filters: Filters): number {
	if (section.state === 'listed') {
		return 0
	}
	const flags = flagsOf(section.row)
	const all = otherFilter(filters) || filters.flags.size === 0
	const photos = all ? section.row.photos : [...filters.flags].reduce((sum, flag) => sum + flags[flag], 0)
	return Math.min(PICTURE_CAP, photos)
}

/** The numbers of the sections not listed, from their summaries. */
export function subtreeCounts(sections: readonly SubtreeSection[], filters: Filters): SubtreeCounts {
	const unlisted = sections.filter((section) => section.state !== 'listed')
	const sum = (value: (row: FolderRow) => number) => unlisted.reduce((total, section) => total + value(section.row), 0)
	const partial = otherFilter(filters) && unlisted.length > 0
	return {
		photos: sum((row) => row.photos),
		decided: sum((row) => row.photos - row.undecided),
		flags: { picked: sum((row) => row.picked), unflagged: sum((row) => row.undecided), rejected: sum((row) => row.rejected) },
		shown: partial ? 0 : unlisted.reduce((total, section) => total + pendingPhotos(section, filters), 0),
		partial,
	}
}

/** The toolbar's chips, progress and shown count of the listed photos and the sections not listed (BROWSE-005.5, .7). */
export function subtreeToolbar(listed: ListedNumbers, counts: SubtreeCounts) {
	const total = listed.total + counts.photos
	const shown = listed.shown + counts.shown
	return {
		flags: { picked: listed.flags.picked + counts.flags.picked, unflagged: listed.flags.unflagged + counts.flags.unflagged, rejected: listed.flags.rejected + counts.flags.rejected },
		decided: listed.decided + counts.decided,
		total,
		shown: counts.partial || shown < total ? shown : null,
		partial: counts.partial,
	}
}

/** A group of the grid: a folder's run of pictures, the photos it holds room for and its section's state, null outside one. */
export interface SectionGroup {
	readonly folder: string
	readonly start: number
	readonly count: number
	readonly pending: number
	readonly state: SectionState | null
}

/** The grid's groups of the sections, in their order, each with its run of listed pictures; a run of no section keeps its place. */
export function sectionGroups(sections: readonly GridSection[], runs: readonly FolderGroup[]): SectionGroup[] {
	const places = new Map(sections.map((section, place) => [section.folder, place]))
	const groups: SectionGroup[] = []
	let next = 0
	const emptyUpTo = (place: number, start: number) => {
		for (; next < place; next++) {
			groups.push({ folder: sections[next]!.folder, start, count: 0, pending: sections[next]!.pending, state: sections[next]!.state })
		}
	}
	for (const run of runs) {
		const place = places.get(run.folder)
		if (place === undefined) {
			groups.push({ ...run, pending: 0, state: null })
			continue
		}
		emptyUpTo(place, run.start)
		groups.push({ ...run, pending: sections[place]!.pending, state: sections[place]!.state })
		next = place + 1
	}
	emptyUpTo(sections.length, runs.reduce((total, run) => total + run.count, 0))
	return groups
}
