// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'

/** One part of the bar: a flag, its photos and their share of the whole in percent. */
export interface FlagPart {
	readonly flag: Flag
	readonly count: number
	readonly share: number
}

/** The bar of rejected, unflagged and picked with what stays and the reject rate (STATS-001.96). */
export interface FlagSplit {
	readonly parts: readonly FlagPart[]
	readonly total: number
	/** The photos that are not rejected. */
	readonly stays: number
	/** The rejected among all in whole percent, null without a photo. */
	readonly rejectRate: number | null
}

const PERCENT = 100
/** The bar's order: what goes first, what stays, what was chosen. */
const ORDER: readonly Flag[] = ['rejected', 'unflagged', 'picked']

/** Splits the counts into the bar's parts in the order *Rejected*, *Unflagged*, *Picked*. */
export function flagSplit(counts: Readonly<Record<Flag, number>>): FlagSplit {
	const total = ORDER.reduce((sum, flag) => sum + counts[flag], 0)
	const shareOf = (count: number) => (total === 0 ? 0 : PERCENT * count / total)
	return {
		parts: ORDER.map((flag) => ({ flag, count: counts[flag], share: shareOf(counts[flag]) })),
		total,
		stays: total - counts.rejected,
		rejectRate: total === 0 ? null : Math.round(shareOf(counts.rejected)),
	}
}
