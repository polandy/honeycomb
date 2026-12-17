// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { nameComparer } from '../shared/l10n.ts'

/** Where a selection folder lies: its parent path from the user root, its name and both joined (SELFOLDERS-001.10). */
export interface FolderPlace {
	readonly parent: string
	readonly name: string
	readonly full: string
}

const SEPARATOR = '/'

/** The folder's path split into its parent path and name, without the leading slash. */
export function folderPlace(path: string): FolderPlace {
	const names = path.split(SEPARATOR).filter((name) => name !== '')
	return { parent: names.slice(0, -1).join(SEPARATOR), name: names.at(-1) ?? '', full: names.join(SEPARATOR) }
}

/** Orders folders by their full path, folder by folder in the user's locale, so same-named folders group under their trips (SELFOLDERS-001.11). */
export function compareFolderPaths(a: string, b: string): number {
	const left = a.split(SEPARATOR).filter((name) => name !== '')
	const right = b.split(SEPARATOR).filter((name) => name !== '')
	const compare = nameComparer()
	for (let index = 0; index < Math.min(left.length, right.length); index++) {
		const order = compare(left[index]!, right[index]!)
		if (order !== 0) {
			return order
		}
	}
	return left.length - right.length
}

/** Whether every word of the query is part of the folder's full path, ignoring case; a blank query finds every folder. */
export function matchesFolderQuery(path: string, query: string): boolean {
	const full = path.toLocaleLowerCase()
	return query.toLocaleLowerCase().split(/\s+/).filter((word) => word !== '').every((word) => full.includes(word))
}
