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

/** Every folder of the tree, depth first. */
function treeOrder(tree: readonly FolderNode[]): FolderNode[] {
	const walk = (node: FolderNode): FolderNode[] => [node, ...node.children.flatMap(walk)]
	return treeTops(tree).flatMap(walk)
}

/** The folders with photos of their own after (`1`) or before (`-1`) the open one, nearest first; the open subtree is passed when it includes its subfolders. */
function folderCandidates(tree: readonly FolderNode[], path: string, subfolders: boolean, direction: 1 | -1): FolderNode[] {
	const order = treeOrder(tree)
	const at = order.findIndex((node) => node.path === path)
	if (at < 0) {
		return []
	}
	const after = subfolders ? order.findIndex((node, index) => index > at && !node.path.startsWith(`${path}/`)) : at + 1
	const candidates = direction === 1 ? order.slice(after < 0 ? order.length : after) : order.slice(0, at).reverse()
	return candidates.filter((node) => node.row !== null)
}

/** The next (`1`) or previous (`-1`) folder with photos of its own in tree order, past the open folder's subtree when it includes its subfolders; null at an end or for a folder the tree does not hold (BROWSE-003). */
export function neighbourFolder(tree: readonly FolderNode[], path: string, subfolders: boolean, direction: 1 | -1): string | null {
	return folderCandidates(tree, path, subfolders, direction)[0]?.path ?? null
}

/** The first folder after the open one in tree order that is not done, as the end card, the end row, the done band and Alt+Shift+Down offer it; null when none is left (BROWSE-003.27). */
export function nextOpenFolder(tree: readonly FolderNode[], path: string, subfolders: boolean): string | null {
	return folderCandidates(tree, path, subfolders, 1).find((node) => node.row!.done === null)?.path ?? null
}
