// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderRow } from './folder-row.ts'

import { newCount } from './folder-row.ts'

/** What the rule reads of a picture: its key, its folder path, whether nothing else decides it, and its modification time. */
export interface DoneFolderReads<P, K> {
	readonly key: (picture: P) => K
	readonly folder: (picture: P) => string
	readonly open: (picture: P) => boolean
	readonly mtime: (picture: P) => number
}

/** The keys of the open pictures a done folder decides: each done folder's open pictures but its *n new*, those modified last, the earlier listed on a tie (FOLDERS-006.19). */
export function doneFolderDecided<P, K>(pictures: readonly P[], rows: readonly FolderRow[], reads: DoneFolderReads<P, K>): ReadonlySet<K> {
	const fresh = new Map(rows.filter((row) => row.done !== null).map((row) => [row.path, newCount(row)]))
	const openByFolder = new Map<string, P[]>()
	for (const picture of pictures) {
		const folder = reads.folder(picture)
		if (fresh.has(folder) && reads.open(picture)) {
			const open = openByFolder.get(folder) ?? []
			open.push(picture)
			openByFolder.set(folder, open)
		}
	}
	const decided = new Set<K>()
	for (const [folder, open] of openByFolder) {
		const latestFirst = [...open].sort((a, b) => reads.mtime(b) - reads.mtime(a))
		latestFirst.slice(fresh.get(folder)).forEach((picture) => decided.add(reads.key(picture)))
	}
	return decided
}
