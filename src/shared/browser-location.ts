// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The page address, which keeps the open cull and the shown statistics period across a browser reload (DECISIONS-002.17, STATS-001.57). */
export interface LocationApi {
	read(): string
	write(hash: string): void
}

/** The page address with real history entries, which Back and Forward walk (BROWSE-006). */
export interface HistoryApi extends LocationApi {
	/** Adds a history entry for the hash. */
	push(hash: string): void
	/** The shown entry's number, higher than that of every entry before it; 0 for one the page has not written yet. */
	entry(): number
	/** Goes one entry back, as the browser's Back does. */
	back(): void
}

/** The key of the entry's number in the history state. */
const ENTRY = 'honeycombEntry'

/** The number in the shown entry's state, null when it holds none, as after a pasted address. */
function storedNumber(): number | null {
	const state: unknown = window.history.state
	return typeof state === 'object' && state !== null && ENTRY in state && typeof state[ENTRY] === 'number' ? state[ENTRY] : null
}

/** The URL of a hash, the bare page for an empty one. */
const urlOf = (hash: string) => (hash === '' ? window.location.pathname + window.location.search : hash)

/** The browser's address: `write` replaces the entry in place, `push` adds one. */
function createBrowserLocation(): HistoryApi {
	/** The highest number seen, so an entry the browser added gets a higher one. */
	let latest = -1
	/** The state of an entry with the number. */
	function numbered(number: number) {
		latest = Math.max(latest, number)
		return { [ENTRY]: number }
	}
	return {
		read: () => window.location.hash,
		write: (hash) => window.history.replaceState(numbered(storedNumber() ?? latest + 1), '', urlOf(hash)),
		push: (hash) => window.history.pushState(numbered((storedNumber() ?? 0) + 1), '', urlOf(hash)),
		entry: () => storedNumber() ?? 0,
		back: () => window.history.back(),
	}
}

export const browserLocation: HistoryApi = createBrowserLocation()
