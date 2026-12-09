// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where a result lies: its library root and the user path of its folder. */
export interface FolderPlace {
	readonly root: string
	readonly folder: string
}

const NAMES = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Orders two places as the search walks them: by the roots' order, then depth first by name (SEARCH-004). */
function walkOrder(roots: readonly string[], a: FolderPlace, b: FolderPlace): number {
	const byRoot = roots.indexOf(a.root) - roots.indexOf(b.root)
	if (byRoot !== 0) {
		return byRoot
	}
	const left = a.folder.split('/')
	const right = b.folder.split('/')
	for (let i = 0; i < Math.min(left.length, right.length); i++) {
		const byName = NAMES.compare(left[i]!, right[i]!)
		if (byName !== 0) {
			return byName
		}
	}
	return left.length - right.length
}

/** The results with `added`, both in walk order, merged at their folders' places (SEARCH-002.7). */
export function mergeAtFolders<T extends FolderPlace>(results: readonly T[], added: readonly T[], roots: readonly string[]): T[] {
	const merged: T[] = []
	let next = 0
	for (const result of results) {
		while (next < added.length && walkOrder(roots, added[next]!, result) < 0) {
			merged.push(added[next++]!)
		}
		merged.push(result)
	}
	return merged.concat(added.slice(next))
}

/** The library root a folder lies in: the longest root holding it, the home folder `/` when none does. */
export function rootOf(roots: readonly string[], path: string): string {
	const holding = roots.filter((root) => path === root || path.startsWith(`${root}/`))
	return holding.reduce((longest, root) => (root.length > longest.length ? root : longest), '/')
}
