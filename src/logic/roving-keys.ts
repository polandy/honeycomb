// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How far each arrow key moves along a row of chips. */
const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 }

/** The chip a key moves the focus to in a row of `count`, `null` for a key the row leaves alone. */
export function rovingIndex(key: string, index: number, count: number): number | null {
	if (count === 0) {
		return null
	}
	if (key === 'Home') {
		return 0
	}
	if (key === 'End') {
		return count - 1
	}
	const step = STEPS[key]
	return step === undefined ? null : Math.max(0, Math.min(count - 1, index + step))
}
