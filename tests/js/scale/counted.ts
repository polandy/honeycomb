// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A value whose element reads are counted, and the count since the last reset. */
export interface Counted<T> {
	readonly value: T
	readonly reads: () => number
	readonly reset: () => void
}

/** The array behind a proxy that counts every element it hands out, by index or iteration. */
export function countedArray<T>(items: readonly T[]): Counted<readonly T[]> {
	let reads = 0
	const value = new Proxy(items, {
		get(target, key, receiver) {
			if (typeof key === 'string' && /^\d+$/.test(key)) {
				reads += 1
			}
			return Reflect.get(target, key, receiver) as unknown
		},
	})
	return { value, reads: () => reads, reset: () => (reads = 0) }
}

/** The map behind a proxy that counts each `get` and `has` as one read, and each walk over it as one read per entry. */
export function countedMap<K, V>(map: ReadonlyMap<K, V>): Counted<ReadonlyMap<K, V>> {
	let reads = 0
	const walks = new Set<PropertyKey>(['entries', 'keys', 'values', 'forEach', Symbol.iterator])
	const value = new Proxy(map, {
		get(target, key) {
			const member = Reflect.get(target, key, target) as unknown
			if (typeof member !== 'function') {
				return member
			}
			return (...args: unknown[]) => {
				reads += key === 'get' || key === 'has' ? 1 : walks.has(key) ? target.size : 0
				return (member as (...args: unknown[]) => unknown).apply(target, args)
			}
		},
	})
	return { value, reads: () => reads, reset: () => (reads = 0) }
}
