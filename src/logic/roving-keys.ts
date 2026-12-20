// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How far each arrow key moves along a row of chips. */
const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 }

/** How far each arrow key moves along a list of rows or cards: up and down step like left and right. */
const LIST_STEPS: Readonly<Record<string, number>> = { ...STEPS, ArrowUp: -1, ArrowDown: 1 }

/** The chip a key moves the focus to in a row of `count`, `null` for a key the row leaves alone. */
export function rovingIndex(key: string, index: number, count: number, steps = STEPS): number | null {
	if (count === 0) {
		return null
	}
	if (key === 'Home') {
		return 0
	}
	if (key === 'End') {
		return count - 1
	}
	const step = steps[key]
	return step === undefined ? null : Math.max(0, Math.min(count - 1, index + step))
}

/** The row or card a key moves the focus to in a list of `count`, `null` for a key the list leaves alone (LOUPE-005.12). */
export function listStep(key: string, index: number, count: number): number | null {
	return rovingIndex(key, index, count, LIST_STEPS)
}
