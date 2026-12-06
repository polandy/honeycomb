// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A deterministic generator (mulberry32) returning integers below a bound. */
export function generator(seed: number): (bound: number) => number {
	let state = seed
	return (bound) => {
		state = (state + 0x6D2B79F5) | 0
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
		return (((mixed ^ (mixed >>> 14)) >>> 0) % bound)
	}
}
