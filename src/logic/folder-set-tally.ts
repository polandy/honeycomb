// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from './folder-row.ts'
import type { FolderSet } from './folder-set.ts'

import { effectiveExclusions, tickAbove } from './folder-set.ts'

/** A folder set's decided photos of all, as the server tallies them. */
export interface Tally {
	readonly decided: number
	readonly total: number
}

/** Whether `path` is `folder` or below it; the root `""` holds every path. */
function within(path: string, folder: string): boolean {
	return folder === '' || path === folder || path.startsWith(`${folder}/`)
}

/** Whether the folder set lists the folder at `path`, as the cull lists it (ADR 0034, ADR 0035). */
function lists(set: FolderSet, excluded: readonly string[], path: string): boolean {
	if (set.paths.includes(path)) {
		return true
	}
	return set.subfolders && !excluded.includes(path) && tickAbove({ paths: set.paths, excluded }, path) !== null
}

/** The folder set's tally from the rows of *Folders*: their photos and those less the undecided; null when a ticked folder lies outside every library root or no row holds a photo (DECISIONS-002.24). */
export function folderSetTally(set: FolderSet, rows: readonly FolderRow[]): Tally | null {
	const roots = new Set(rows.map((row) => row.root))
	if (!set.paths.every((path) => [...roots].some((root) => within(path, root)))) {
		return null
	}
	const excluded = effectiveExclusions(set)
	const listed = rows.filter((row) => lists(set, excluded, row.path))
	const total = listed.reduce((sum, row) => sum + row.photos, 0)
	return total === 0 ? null : { decided: listed.reduce((sum, row) => sum + row.photos - row.undecided, 0), total }
}
