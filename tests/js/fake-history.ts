// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A browser history that records what is pushed and tells each step as the browser does: popstate, then hashchange. */
export function fakeHistory(start: string) {
	const entries = [start]
	const pushed: string[] = []
	/** The entry numbers the page stored, null for an entry the browser added itself. */
	const numbers: (number | null)[] = [0]
	/** The highest number given so far. */
	let latest = 0
	let at = 0
	let changed = () => {}
	/** Tells the page that the address changed. */
	function tell() {
		changed()
		changed()
	}
	function go(delta: 1 | -1) {
		if (entries[at + delta] === undefined) {
			throw new Error(`No history entry at ${at + delta}`)
		}
		at += delta
		tell()
	}
	/** Adds an entry after the shown one and drops those that followed. */
	function add(hash: string, number: number | null) {
		latest = Math.max(latest, number ?? 0)
		at++
		entries.splice(at, entries.length, hash)
		numbers.splice(at, numbers.length, number)
	}
	return {
		entries,
		pushed,
		shown: () => entries[at],
		back: () => go(-1),
		forward: () => go(1),
		/** Follows an address pasted into the open page. */
		paste: (hash: string) => {
			add(hash, null)
			tell()
		},
		onHashChange: (run: () => void) => {
			changed = run
			return () => undefined
		},
		location: {
			read: () => entries[at]!,
			write: (hash: string) => {
				entries[at] = hash
				numbers[at] ??= ++latest
			},
			push: (hash: string) => {
				pushed.push(hash)
				add(hash, (numbers[at] ?? 0) + 1)
			},
			entry: () => numbers[at] ?? 0,
			back: () => go(-1),
		},
	}
}
