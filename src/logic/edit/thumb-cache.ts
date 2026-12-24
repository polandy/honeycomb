// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A bounded cache of finished thumbnails. */
interface ThumbCache<T> {
	/** The entry, which is the most recently used from now on. */
	get(key: string): T | null
	/** Keeps the entry and answers those that left for it, the entry itself when it is larger than the bound. */
	put(key: string, entry: T): readonly T[]
}

/** A cache that holds at most `maxBytes`; the least recently used entries leave first (EDIT-007.13). */
export function createThumbCache<T extends { readonly bytes: number }>(maxBytes: number): ThumbCache<T> {
	// A Map keeps its keys in the order they were set, so the first is the least recently used.
	const entries = new Map<string, T>()
	let held = 0

	/** Takes the entry out. */
	function remove(key: string): T[] {
		const entry = entries.get(key)
		if (entry === undefined) {
			return []
		}
		entries.delete(key)
		held -= entry.bytes
		return [entry]
	}

	return {
		get: (key) => {
			const [entry] = remove(key)
			if (entry === undefined) {
				return null
			}
			entries.set(key, entry)
			held += entry.bytes
			return entry
		},
		put: (key, entry) => {
			const left = remove(key)
			if (entry.bytes > maxBytes) {
				return [...left, entry]
			}
			entries.set(key, entry)
			held += entry.bytes
			while (held > maxBytes) {
				left.push(...remove(entries.keys().next().value!))
			}
			return left
		},
	}
}
