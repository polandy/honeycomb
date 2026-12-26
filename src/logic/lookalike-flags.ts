// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'
import type { FlagState, HeldFlag } from './flag-settle.ts'
import type { StatsCounts } from './stats-counts.ts'

import { CLEARED } from './decision-change.ts'
import { FLAG } from './decision.ts'
import { flagCounts } from './stats-counts.ts'

/** A similar photo as the group flags it: its lead, name, photo members and lock (LOUPE-005). */
export interface FlagTarget {
	readonly fileId: number
	readonly name: string
	readonly members: readonly number[]
	readonly locked: boolean
}

/** A target with its state before a step. */
export interface FlagHolder {
	readonly target: FlagTarget
	readonly before: FlagState
}

/** One picture's state before and after a step. */
export interface FlagChange extends FlagHolder {
	readonly after: FlagState
}

/** One undo step of the group: the picture it picked, if any, and every change. */
export interface GroupFlagStep {
	readonly picked: FlagTarget | null
	readonly changes: readonly FlagChange[]
}

/** One member's whole state as the save sends it (DECISIONS-001.23), the picture's counts on its first member. */
export interface GroupFlagItem extends FlagState {
	readonly fileId: number
	readonly counts?: StatsCounts
}

/** The files of a group save that were not saved: by a failed save, or skipped by the server. */
export interface GroupFlagAnswer {
	readonly failed: readonly number[]
	readonly skipped: readonly number[]
}

/** Whether both states are the same. */
export function sameState(left: FlagState, right: FlagState): boolean {
	return left.flag === right.flag && left.keepRaw === right.keepRaw
}

/** A picture's state as its members' latest row, the first member's of rows of the same second, unflagged without one (DECISIONS-001.28). */
export function pictureFlag(members: readonly number[], rows: readonly HeldFlag[]): FlagState {
	let latest: HeldFlag | null = null
	for (const fileId of members) {
		const row = rows.find((held) => held.fileId === fileId)
		if (row !== undefined && (latest === null || row.updatedAt > latest.updatedAt)) {
			latest = row
		}
	}
	return latest === null ? CLEARED : { flag: latest.flag, keepRaw: latest.keepRaw }
}

/** The flag a press of `pressed` sets: unflagged when it is set already, as *Pick* toggles in the loupe (LOUPE-002.23). */
export function toggledFlag(current: Flag, pressed: Flag): Flag {
	return current === pressed ? FLAG.UNFLAGGED : pressed
}

/** The change to `flag`, or null for a locked picture or one that has it already. */
function changeTo({ target, before }: FlagHolder, flag: Flag): FlagChange | null {
	return target.locked || before.flag === flag ? null : { target, before, after: { ...before, flag } }
}

/** The step that sets one picture's flag; null when nothing changes (LOUPE-005.13, .16). */
export function flagStep(holder: FlagHolder, flag: Flag): GroupFlagStep | null {
	const change = changeTo(holder, flag)
	return change === null ? null : { picked: null, changes: [change] }
}

/** Picks the focused picture and rejects the others, locked ones left out; `focused` null rejects only; null when nothing changes or the focus is locked (LOUPE-005.14). */
export function pickRestStep(focused: FlagHolder | null, others: readonly FlagHolder[]): GroupFlagStep | null {
	if (focused?.target.locked === true) {
		return null
	}
	const pick = focused === null ? null : changeTo(focused, FLAG.PICKED)
	const changes = [...(pick === null ? [] : [pick]), ...others.flatMap((other) => changeTo(other, FLAG.REJECTED) ?? [])]
	return changes.length === 0 ? null : { picked: pick?.target ?? null, changes }
}

/** The step that takes `step` back. */
export function reversed(step: GroupFlagStep): GroupFlagStep {
	return { picked: step.picked, changes: step.changes.map(({ target, before, after }) => ({ target, before: after, after: before })) }
}

/** The items that save a step: every member's whole state, the counts on each picture's first member (STATS-001). */
export function stepItems(step: GroupFlagStep): GroupFlagItem[] {
	return step.changes.flatMap(({ target, before, after }) => target.members.map((fileId, at) => {
		const counts = flagCounts(before.flag, after.flag)
		return at === 0 && Object.keys(counts).length > 0 ? { fileId, ...after, counts } : { fileId, ...after }
	}))
}

/** The changes whose picture has a member among `fileIds`. */
export function changesNaming(step: GroupFlagStep, fileIds: readonly number[]): FlagChange[] {
	const named = new Set(fileIds)
	return step.changes.filter((change) => change.target.members.some((fileId) => named.has(fileId)))
}
