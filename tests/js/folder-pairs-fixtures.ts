// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderKind, FolderPair, FolderPairSide } from '../../src/logic/folder-pairs.ts'

/** One side of a pair; the coverage follows copies and pictures. */
export function side(folderId: number, path: string, kind: FolderKind, over: Partial<FolderPairSide> = {}): FolderPairSide {
	return { folderId, path, kind, overridden: false, pictures: 420, copies: 412, bytes: 4100, coverage: 98, ...over }
}

/** A pair of a trip folder and a backup folder with no rule. */
export function pair(id: string, over: Partial<FolderPair> = {}): FolderPair {
	return {
		id,
		groups: 412,
		copies: 824,
		bytes: 8000,
		savedBytes: 3900,
		tiers: { exact: 400, same: 12 },
		decide: 0,
		check: 0,
		moreFolders: 0,
		state: 'no-rule',
		keep: null,
		a: side(501, 'Photos/2020/2020-08 Gardasee', 'trip'),
		b: side(502, 'Photos/Handy-Backup 2020/DCIM/Camera', 'backup', { coverage: 100 }),
		...over,
	}
}
