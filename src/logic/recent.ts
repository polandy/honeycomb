import type { CountState } from './decision.ts'
import type { FolderSet } from './folder-set.ts'
import type { ResumePosition } from './resume-position.ts'

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { COUNT_STATE } from './decision.ts'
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
	/** Whether the decided count can be shown; a stored one always is (DECISIONS-002.26). */
	readonly count?: CountState
}

/** The positions in their order with their stored count, the count the toolbar had at the last save; the open folder set marked with the toolbar's live count (DECISIONS-002.24). */
export function recentFolderSets(positions: readonly ResumePosition[], current: FolderSet | null, progress: { decided: number, total: number }, count: CountState = COUNT_STATE.FINAL): RecentFolderSet[] {
	const key = current === null ? null : folderSetKey(current)
	return positions.map((position) => (folderSetKey(position.folderSet) === key
		? { position, current: true, decided: progress.decided, total: progress.total, ...(count === COUNT_STATE.FINAL ? {} : { count }) }
		: { position, current: false, decided: position.decided, total: position.total }))
}

/** The positions with a saved one first, in place of the one of the same folder set, the most recent kept. */
export function withPosition(positions: readonly ResumePosition[], saved: ResumePosition): ResumePosition[] {
	const key = folderSetKey(saved.folderSet)
	return [saved, ...positions.filter((position) => folderSetKey(position.folderSet) !== key)].slice(0, RECENT_LIMIT)
}

/** The most recent position that still has undecided photos, which *Continue* offers (FOLDERS-007.26). */
export function continuePosition<P extends ResumePosition>(positions: readonly P[]): P | null {
	return positions.find((position) => position.decided < position.total) ?? null
}
