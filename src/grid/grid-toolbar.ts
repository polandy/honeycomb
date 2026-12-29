// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'
import type { CountState } from '../logic/decision.ts'
import type { Flag } from '../logic/decision.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { GridDoneState } from '../logic/grid-done.ts'
import type { SortOrder } from '../logic/picture-order.ts'

/** The folders of the cull. */
export interface ToolbarFolders {
	readonly set: FolderSet
	/** How many folders the cull's pictures are in. */
	readonly count: number
	/** The cull was opened from *Folders*: the toolbar goes back to it, not to the folder picker. */
	readonly back: boolean
	/** Whether the folder tree shows beside the grid; absent where the page has no tree (BROWSE-001.5). */
	readonly tree?: boolean
}

/** How the grid shows the cull. */
export interface ToolbarView {
	readonly tileSize: number
	readonly groupByFolder: boolean
	/** Whether each tile has its name bar (GRID-004). */
	readonly fileNames: boolean
	readonly sortOrder: SortOrder
	/** The pressed flags of the flag filter. */
	readonly flags: ReadonlySet<Flag>
	/** The pictures of each flag in the cull, whatever the filters hide (GRID-002.13). */
	readonly flagCounts: Readonly<Record<Flag, number>>
	readonly filtersOpen: boolean
	/** How many filter groups have a choice, each chosen tag counting as one. */
	readonly activeFilters: number
	/** The page's view, which sets its preset (BROWSE-002). */
	readonly pageView: PageView
}

/** How far the cull is decided. */
export interface ToolbarProgress {
	readonly decided: number
	readonly total: number
	/** The photos the grid shows while the filters hide some of the cull, else null. */
	readonly shown: number | null
	/** Whether the folder set was cut, so the numbers count the shown photos only. */
	readonly cut?: boolean
	/** Whether the decided count can be shown; final when absent (DECISIONS-002.26). */
	readonly count?: CountState
	/** Whether the shown count is a lower bound, as sections not listed are still to filter (BROWSE-005.7). */
	readonly partial?: boolean
	/** Whether the photos are search results, which the count line calls found photos (SEARCH-003.18). */
	readonly found?: boolean
}

/** Selection mode and how many pictures it holds. */
export interface ToolbarSelection {
	readonly selecting: boolean
	readonly selected: number
}

/** What the toolbar's actions act on; each action is held while it has nothing. */
export interface ToolbarTasks {
	/** Why *Move* waits: a move runs; null when it may start. */
	readonly moveBlocked: string | null
	/** How many pictures are rejected. */
	readonly rejected: number
	/** How many series are left to compare. */
	readonly series: number
	/** How many series *Reduce series to the sharpest* decides (SERIES-008.2). */
	readonly reducible: number
	readonly rawRemovable: number
	/** How many rateable pictures *Clear picks/rejects* resets. */
	readonly clearable: number
	/** How many XMP files *Write picks/rejects to XMP* writes. */
	readonly xmpToWrite: number
	/** How many pictures *Move picks* or, while a filter is on, *Move filtered* opens the move dialog on. */
	readonly movable: number
	/** How many pictures of the folder set *Move all* opens the move dialog on, whatever the filter (MOVE-005.1). */
	readonly allMovable: number
	/** The base name of the picture *Resume* opens the loupe at, null when there is none. */
	readonly resumeName: string | null
	/** Whether the toolbar shows *Resume* for that picture (DECISIONS-002.14). */
	readonly resumeOffered: boolean
	/** Whether an admin protects the originals, which hides *Review rejects*, *Remove RAWs* and the move entries (ADR 0079). */
	readonly originalsProtected: boolean
	/** Why the file actions are off: the search results show; null in a folder (SEARCH-005.6). */
	readonly filesOff: string | null
}

/** The open folder's done status as the toolbar shows it (FOLDERS-008.15 to .18). */
export interface ToolbarDone {
	readonly state: GridDoneState
	readonly undecided: number
	/** When the folder was marked done, Unix seconds; null while it is not. */
	readonly at: number | null
}

/** How many pictures *Compare* needs selected (SERIES-010.13). */
export const COMPARED = 2
