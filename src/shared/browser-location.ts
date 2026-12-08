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
}

/** The URL of a hash, the bare page for an empty one. */
const urlOf = (hash: string) => (hash === '' ? window.location.pathname + window.location.search : hash)

/** The browser's address: `write` replaces the entry in place, `push` adds one. */
export const browserLocation: HistoryApi = {
	read: () => window.location.hash,
	write: (hash) => window.history.replaceState(null, '', urlOf(hash)),
	push: (hash) => window.history.pushState(null, '', urlOf(hash)),
}
