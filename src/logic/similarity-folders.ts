// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A Similarity run that was going when honeycomb was left: its folders and photos done of total (SERIES-004.35). */
export interface InterruptedRun {
	readonly paths: readonly string[]
	readonly done: number
	readonly total: number
}

/** The hash counts of one scanned folder of a run. */
export interface FolderCounts {
	readonly path: string
	readonly found: number
	readonly hashed: number
	readonly failed: number
	readonly listed: boolean
}

/** Where one folder of a run stands (SERIES-004.31). */
export type FolderRunState = 'waiting' | 'working' | 'done' | 'stopped'

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')

/** Whether `path` lies below `folder`; the root `/` holds every other folder. */
function liesIn(path: string, folder: string): boolean {
	return path !== folder && path.startsWith(folder === '/' ? '/' : `${folder}/`)
}

/** The outermost other chosen folder `path` lies in, or null when none covers it (SERIES-004.28). */
export function coveringFolder(chosen: readonly string[], path: string): string | null {
	const covers = chosen.filter((folder) => liesIn(path, folder))
	return covers.reduce<string | null>((outer, folder) => (outer === null || folder.length < outer.length ? folder : outer), null)
}

/** The chosen folders no other chosen folder covers, in the order chosen: the folders a run scans. */
export function scannedFolders(chosen: readonly string[]): string[] {
	return chosen.filter((path) => coveringFolder(chosen, path) === null)
}

/** The choice with `path` ticked at the end, or let go when it was ticked. */
export function toggleFolder(chosen: readonly string[], path: string): string[] {
	return chosen.includes(path) ? chosen.filter((each) => each !== path) : [...chosen, path]
}

/** Parses JSON, or gives undefined for text that is none. */
function parseJson(stored: string | null): unknown {
	if (stored === null) {
		return undefined
	}
	try {
		return JSON.parse(stored)
	} catch {
		return undefined
	}
}

/** The stored chosen folders; anything else is none chosen. */
export function parseChosenFolders(stored: string | null): string[] {
	const value = parseJson(stored)
	return isStrings(value) ? value : []
}

/** The stored record of an interrupted run; null for none or a broken one. */
export function parseInterruptedRun(stored: string | null): InterruptedRun | null {
	const value = parseJson(stored)
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return null
	}
	const { paths, done, total } = value as Record<string, unknown>
	if (!isStrings(paths) || paths.length === 0 || typeof done !== 'number' || typeof total !== 'number') {
		return null
	}
	return { paths, done, total }
}

/** Where a folder stands, from its counts, whether its pages were asked for and whether the run stopped. */
export function folderRunState(counts: FolderCounts, started: boolean, stopped: boolean): FolderRunState {
	const done = counts.listed && counts.hashed + counts.failed >= counts.found
	if (done) {
		return 'done'
	}
	if (stopped) {
		return 'stopped'
	}
	return started ? 'working' : 'waiting'
}
