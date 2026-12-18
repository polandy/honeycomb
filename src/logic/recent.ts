import type { Tally } from './folder-set-tally.ts'
// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderSet } from './folder-set.ts'
import type { ResumePosition } from './resume-position.ts'

import { folderSetKey } from './folder-set.ts'

/** How many positions the server keeps per user, `PositionService::RECENT_LIMIT`. */
const RECENT_LIMIT = 20

/** One folder set under *Recent*: its stored position and its progress (DECISIONS-002.8). */
export interface RecentFolderSet {
	readonly position: ResumePosition
	/** Whether it is the folder set of the open cull. */
	readonly current: boolean
	readonly decided: number
	readonly total: number
}

/** The positions in their order with the server's tally, else their stored count; the open folder set marked with the progress of its cull, not below that count while `settling` (DECISIONS-002.24). */
export function recentFolderSets(positions: readonly ResumePosition[], current: FolderSet | null, progress: Tally, settling = false, tally: (set: FolderSet) => Tally | null = () => null): RecentFolderSet[] {
	const key = current === null ? null : folderSetKey(current)
	return positions.map((position) => {
		const counted = tally(position.folderSet) ?? position
		return folderSetKey(position.folderSet) === key
			? { position, current: true, decided: settling ? Math.max(progress.decided, counted.decided) : progress.decided, total: progress.total }
			: { position, current: false, decided: counted.decided, total: counted.total }
	})
}

/** The positions with a saved one first, in place of the one of the same folder set, the most recent kept. */
export function withPosition(positions: readonly ResumePosition[], saved: ResumePosition): ResumePosition[] {
	const key = folderSetKey(saved.folderSet)
	return [saved, ...positions.filter((position) => folderSetKey(position.folderSet) !== key)].slice(0, RECENT_LIMIT)
}

/** The most recent position that still has undecided photos, which *Continue* offers (FOLDERS-007.26). */
export function continuePosition(positions: readonly ResumePosition[]): ResumePosition | null {
	return positions.find((position) => position.decided < position.total) ?? null
}
