// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from './folder-set.ts'

import { breadcrumbs, effectiveExclusions, isHiddenFolder, tickAbove } from './folder-set.ts'

/** The path of the user's home folder, the tree's root. */
export const ROOT = ''

/** The path the key moves give the group row of the folders outside the library roots. */
export const OUTSIDE_GROUP = '\0outside'

/** A folder as the tree shows it. */
export interface TreeFolder {
	readonly name: string
	readonly path: string
	readonly hasSubfolders: boolean
	/** Pictures of its own (a RAW+JPEG pair counts once), null for a hidden or unlistable folder. */
	readonly pictures: number | null
	/** Pictures of its own and of every folder below it, null for a hidden folder or an unknown count. */
	readonly picturesBelow: number | null
	/** Whether the count below may miss files (unscanned, or a Team folder with advanced permissions). */
	readonly picturesBelowApproximate: boolean
	/** Orphaned sidecars of its own, null for a hidden or unlistable folder. */
	readonly orphanedSidecars: number | null
	/** Orphaned sidecars of its own and of every folder below it, null for a hidden folder or an unknown count. */
	readonly orphanedSidecarsBelow: number | null
}

/** What the tree knows of one folder's child folders. */
export type Branch
	= | { readonly state: 'loading' }
		| { readonly state: 'failed' }
		| { readonly state: 'loaded', readonly folders: readonly TreeFolder[] }

/** Why a note row stands in for the children of an expanded folder. */
export type TreeNote = 'loading' | 'failed' | 'empty'

/** The top-level folders outside the library roots, folded into one group row. */
export interface OutsideGroup {
	readonly isOutside: (path: string) => boolean
	readonly open: boolean
}

/** One shown row: a folder, the group of folders outside the roots, or a note under an expanded folder; the root's rows are level 1. */
export type TreeRow
	= | { readonly kind: 'group', readonly count: number, readonly open: boolean, readonly level: 1, readonly parent: string }
		| { readonly kind: 'folder', readonly folder: TreeFolder, readonly level: number, readonly expanded: boolean, readonly parent: string }
		| { readonly kind: 'note', readonly note: TreeNote, readonly level: number, readonly parent: string }

/** Where a key moves the focus, or what it expands or collapses; null when it does nothing. */
export type TreeMove = { readonly focus: string } | { readonly expand: string } | { readonly collapse: string } | null

/** The rows shown, depth first: each expanded folder's children, or a note, right below it. */
export function visibleRows(branches: ReadonlyMap<string, Branch>, expanded: ReadonlySet<string>, outside?: OutsideGroup): TreeRow[] {
	const rows: TreeRow[] = []
	const addBranch = (parent: string, level: number) => {
		const branch = branches.get(parent) ?? { state: 'loading' }
		if (branch.state !== 'loaded' || branch.folders.length === 0) {
			rows.push({ kind: 'note', note: branch.state === 'loaded' ? 'empty' : branch.state, level, parent })
			return
		}
		const addFolder = (folder: TreeFolder) => {
			const open = folder.hasSubfolders && expanded.has(folder.path)
			rows.push({ kind: 'folder', folder, level, expanded: open, parent })
			if (open) {
				addBranch(folder.path, level + 1)
			}
		}
		const away = parent === ROOT && outside !== undefined ? branch.folders.filter((folder) => outside.isOutside(folder.path)) : []
		branch.folders.filter((folder) => !away.includes(folder)).forEach(addFolder)
		if (away.length > 0) {
			rows.push({ kind: 'group', count: away.length, open: outside!.open, level: 1, parent })
			if (outside!.open) {
				away.forEach(addFolder)
			}
		}
	}
	addBranch(ROOT, 1)
	return rows
}

/** The path of a folder or group row, the key a move names it by. */
export function rowPath(row: Exclude<TreeRow, { kind: 'note' }>): string {
	return row.kind === 'group' ? OUTSIDE_GROUP : row.folder.path
}

const isOpen = (row: Exclude<TreeRow, { kind: 'note' }>) => (row.kind === 'group' ? row.open : row.expanded)

/** What `key` does on the folder or group row of `path`, after the WAI-ARIA tree pattern. */
export function treeKey(rows: readonly TreeRow[], path: string, key: string): TreeMove {
	const folders = rows.filter((row) => row.kind !== 'note')
	const index = folders.findIndex((row) => rowPath(row) === path)
	const row = folders[index]
	if (row === undefined) {
		return null
	}
	const focus = (target: (typeof folders)[number] | undefined) => (target === undefined ? null : { focus: rowPath(target) })
	switch (key) {
		case 'ArrowDown':
			return focus(folders[index + 1])
		case 'ArrowUp':
			return focus(folders[index - 1])
		case 'Home':
			return focus(folders[0])
		case 'End':
			return focus(folders.at(-1))
		case 'ArrowRight':
			if (!isOpen(row)) {
				return row.kind === 'group' || row.folder.hasSubfolders ? { expand: path } : null
			}
			return row.kind === 'group' || folders[index + 1]?.parent === path ? focus(folders[index + 1]) : null
		case 'ArrowLeft':
			if (isOpen(row)) {
				return { collapse: path }
			}
			return row.kind === 'group' || row.parent === ROOT ? null : { focus: row.parent }
		default:
			return null
	}
}

/** The folders to expand so that every one of `paths` shows, outermost first. */
export function foldersToExpand(paths: readonly string[]): string[] {
	const above = paths.flatMap((path) => breadcrumbs(path).slice(1, -1).map((crumb) => crumb.path))
	return [...new Set(above)].sort((a, b) => a.split('/').length - b.split('/').length)
}

/** How many of the ticked folders lie at any depth below `path`. */
export function tickedBelow(ticked: readonly string[], path: string): number {
	return ticked.filter((each) => each.startsWith(`${path}/`)).length
}

/** The nearest ticked folder above `path` that *Include subfolders* takes it along with; null when none or when `path` is ticked, hidden or excluded. */
export function includedBy(set: Pick<FolderSet, 'paths' | 'excluded'>, path: string): string | null {
	if (set.paths.includes(path)) {
		return null
	}
	for (const crumb of breadcrumbs(path).slice(1).reverse()) {
		if (set.paths.includes(crumb.path)) {
			return crumb.path
		}
		if (isHiddenFolder(crumb.name) || set.excluded?.includes(crumb.path)) {
			return null
		}
	}
	return null
}

/** The ticked folder an excluded folder at `path` is left out of; null when it leaves nothing out. */
export function excludedFrom(set: FolderSet, path: string): string | null {
	return effectiveExclusions(set).includes(path) ? tickAbove(set, path) : null
}

/** How many of the excluded folders that leave something out lie at any depth below `path`. */
export function excludedBelow(set: FolderSet, path: string): number {
	return effectiveExclusions(set).filter((each) => each.startsWith(`${path}/`)).length
}

/** The pictures a folder row shows: its own while expanded or without subfolders, else all below it, maybe approximately; null for none or unknown. */
export function rowPictures(folder: TreeFolder, expanded: boolean): { readonly count: number, readonly below: boolean, readonly approximate: boolean } | null {
	const below = folder.hasSubfolders && !expanded
	const count = below ? folder.picturesBelow : folder.pictures
	return count === null || count === 0 ? null : { count, below, approximate: below && folder.picturesBelowApproximate }
}

/** The orphaned sidecars a folder row notes: its own while expanded or without subfolders, else all below it; null for none or unknown. */
export function rowOrphans(folder: TreeFolder, expanded: boolean): number | null {
	const count = folder.hasSubfolders && !expanded ? folder.orphanedSidecarsBelow : folder.orphanedSidecars
	return count === null || count === 0 ? null : count
}

/** Whether a folder row is known to hold no pictures: its own while expanded or without subfolders, else all below it. */
export function rowNoPhotos(folder: TreeFolder, expanded: boolean): boolean {
	return (folder.hasSubfolders && !expanded ? folder.picturesBelow : folder.pictures) === 0
}

/** Whether a folder has subfolders but no pictures of its own, so ticking it alone would count none. */
export function ownPhotosMissing(folder: TreeFolder): boolean {
	return folder.hasSubfolders && folder.pictures === 0
}
