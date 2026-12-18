// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderKind, FolderPair, PairSide } from './folder-pairs.ts'

/** What the merge would write into the kept copies of the groups that follow a rule, counted per keeper (DUPLICATES-007.10). */
export interface MergeTotals {
	readonly ratings: number
	readonly tagSets: number
	readonly flags: number
	readonly labels: number
	readonly keepRaw: number
}

/** What a pair rule would do, as `GET /api/v1/duplicates/folders/preview` gives it. */
export interface PairRulePreview {
	readonly groups: number
	readonly follow: number
	readonly decide: number
	readonly check: number
	readonly reasons: Readonly<Record<string, number>>
	readonly merge: MergeTotals
}

/** The keeper rank of each kind; selection and slideshow have none (DUPLICATES-008). */
const RANK: Readonly<Partial<Record<FolderKind, number>>> = { trip: 1, other: 2, import: 3, export: 4, backup: 5 }
const MERGE_FIELDS = ['ratings', 'tagSets', 'flags', 'labels', 'keepRaw'] as const

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

/** Whether a value is a preview as the server sends it; an empty `reasons` may come as a list. */
export function isPairRulePreview(value: unknown): value is PairRulePreview {
	if (!isRecord(value) || !isCount(value.groups) || !isCount(value.follow) || !isCount(value.decide) || !isCount(value.check)) {
		return false
	}
	const reasons = Array.isArray(value.reasons) && value.reasons.length === 0 ? {} : value.reasons
	const merge = value.merge
	return isRecord(reasons) && Object.values(reasons).every(isCount) && isRecord(merge) && MERGE_FIELDS.every((field) => isCount(merge[field]))
}

/** The side the folder kinds suggest keeping: `a` when its kind ranks before `b`'s, else none. */
export function suggestedSide(pair: FolderPair): PairSide | null {
	const [a, b] = [RANK[pair.a.kind], RANK[pair.b.kind]]
	return a !== undefined && b !== undefined && a < b ? 'a' : null
}

/** The path of the folder a rule keeps, null for *Decide per group*. */
export function keptPath(pair: FolderPair, side: PairSide | null): string | null {
	return side === null ? null : pair[side].path
}
