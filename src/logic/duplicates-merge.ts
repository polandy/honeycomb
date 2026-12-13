// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ColourLabel, DecisionDelta } from './decision.ts'
import type { DuplicateCopy, DuplicateGroup } from './duplicates.ts'
import type { Tag } from './tag.ts'

import { COLOUR_LABELS } from './decision.ts'

/** What the keeper takes over from the group's copies: the decision fields that change and the tags it lacks (DUPLICATES-006.1). */
export interface KeeperMerge {
	readonly decision: DecisionDelta
	readonly tags: readonly Tag[]
}

const isColourLabel = (label: string | null): label is ColourLabel => COLOUR_LABELS.some((each) => each === label)

/** The merged flag: pick or reject when the copies agree on it, none when both are present. */
function mergedFlag(copies: readonly DuplicateCopy[]): 'picked' | 'rejected' | null {
	const picked = copies.some((copy) => copy.flag === 'picked')
	const rejected = copies.some((copy) => copy.flag === 'rejected')
	return picked === rejected ? null : picked ? 'picked' : 'rejected'
}

/** The merge of every copy of the group into the copy at `keeper`: only what changes the keeper. */
export function keeperMerge(group: DuplicateGroup, keeper: number): KeeperMerge {
	const own = group.copies[keeper]
	if (own === undefined) {
		throw new RangeError(`The group ${group.id} has no copy ${keeper}`)
	}
	const others = group.copies.filter((_, index) => index !== keeper)
	const decision: { -readonly [K in keyof DecisionDelta]: DecisionDelta[K] } = {}
	const flag = mergedFlag(group.copies)
	if (flag !== null && flag !== own.flag) {
		decision.flag = flag
	}
	if (!own.keepRaw && others.some((copy) => copy.keepRaw)) {
		decision.keepRaw = true
	}
	const rating = Math.max(...group.copies.map((copy) => copy.rating ?? 0))
	if (rating > (own.rating ?? 0)) {
		decision.rating = rating
	}
	const label = others.map((copy) => copy.colourLabel).find(isColourLabel)
	if (!isColourLabel(own.colourLabel) && label !== undefined) {
		decision.colourLabel = label
	}
	const tags = [...new Set(others.flatMap((copy) => copy.tags))].filter((tag) => !own.tags.includes(tag))
	return { decision, tags }
}

/** Whether the merge changes nothing, so nothing is written. */
export function mergeIsEmpty(merge: KeeperMerge): boolean {
	return Object.keys(merge.decision).length === 0 && merge.tags.length === 0
}
