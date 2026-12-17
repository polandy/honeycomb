// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Where a level's list was scrolled when it was left, and how many of its rows were shown. */
export interface LevelScroll {
	readonly top: number
	readonly shown: number
}

/** The levels left on the way down, by path; null is the *Library*. */
export type LevelScrolls = ReadonlyMap<string | null, LevelScroll>

/** Whether `ancestor` is a level above `path`; the *Library* is above every level. */
function isAncestor(ancestor: string | null, path: string | null): boolean {
	return path !== null && (ancestor === null || path.startsWith(`${ancestor}/`))
}

/** The scrolls kept after leaving `from` for `to` and the one to restore there: only a level above `to` is kept, a level opened by going down starts at its top (FOLDERS-009.32). */
export function openLevelScroll(saved: LevelScrolls, from: string | null, left: LevelScroll, to: string | null): { saved: Map<string | null, LevelScroll>, restore: LevelScroll | null } {
	const all = new Map(saved).set(from, left)
	const restore = all.get(to) ?? null
	return { saved: new Map([...all].filter(([path]) => isAncestor(path, to))), restore }
}
