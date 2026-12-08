// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderNode, FolderSums } from './folder-hierarchy.ts'
import type { KeyRow } from './tree-keys.ts'

import { scopeSums, subtreeRows, subtreeState } from './folder-hierarchy.ts'

/** A shown row of the Browse folder tree, summed over its subtree (BROWSE-001). */
export interface LibraryTreeRow extends KeyRow {
	readonly name: string
	readonly node: FolderNode
	/** 1 for a top row. */
	readonly level: number
	readonly sums: FolderSums
}

/** What a row shows after its count: the badge *n new*, the done mark, or the split bar. */
export type TreeMark = 'new' | 'done' | 'split'

/** The top rows: the folders of the one root without photos of its own, else each root with photos. */
export function treeTops(tree: readonly FolderNode[]): readonly FolderNode[] {
	const [only] = tree
	if (tree.length === 1 && only!.row === null) {
		return only!.children
	}
	return tree.filter((node) => node.row !== null || node.children.length > 0)
}

/** The rows shown: the top rows and, below each open row, its children one level deeper. */
export function libraryTreeRows(tree: readonly FolderNode[], expanded: ReadonlySet<string>): LibraryTreeRow[] {
	const rows: LibraryTreeRow[] = []
	const add = (node: FolderNode, level: number, parent: string | null) => {
		const expandable = node.children.length > 0
		const open = expandable && expanded.has(node.path)
		rows.push({ path: node.path, parent, expandable, open, name: node.name, node, level, sums: scopeSums(node, true) })
		if (open) {
			node.children.forEach((child) => add(child, level + 1, node.path))
		}
	}
	treeTops(tree).forEach((node) => add(node, 1, null))
	return rows
}

/** The mark of a row: new photos first, then a done subtree, else the bar (BROWSE-001.2). */
export function treeMark(sums: FolderSums): TreeMark {
	if (sums.fresh > 0) {
		return 'new'
	}
	return subtreeState(sums) === 'done' ? 'done' : 'split'
}

/** The rows to open so that the folder at `path` shows, outermost first; none when the tree does not hold it. */
export function pathsToOpen(tree: readonly FolderNode[], path: string): string[] {
	const above: string[] = []
	const find = (nodes: readonly FolderNode[]): boolean => nodes.some((node) => {
		if (node.path === path) {
			return true
		}
		above.push(node.path)
		if (find(node.children)) {
			return true
		}
		above.pop()
		return false
	})
	return find(treeTops(tree)) ? above : []
}

/** The first folder in tree order with photos of its own, null for none. */
export function firstFolder(tree: readonly FolderNode[]): string | null {
	const first = treeTops(tree).flatMap(subtreeRows)[0]
	return first?.path ?? null
}
