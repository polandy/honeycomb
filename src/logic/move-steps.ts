// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** An input the move still lacks: the target folder, the job code, a valid folder or file pattern. */
export type MoveMissing = 'target' | 'job' | 'folder' | 'file'

/** A step of the move dialog: Destination, New names, Confirm; 4 is the move itself. */
export type MoveStep = 1 | 2 | 3

/** Whether the dialog may go on to a step, else the step and input that block it. */
export type Advance = { readonly ok: true } | { readonly ok: false, readonly step: MoveStep, readonly missing: MoveMissing }

/** Each input in the order the dialog asks for it, with the step that asks. */
const ASKED_IN: readonly (readonly [MoveMissing, MoveStep])[] = [['target', 1], ['job', 1], ['folder', 1], ['file', 2]]

/** Whether the dialog may go on to `to`; else the first missing input of an earlier step (MOVE-004.30). */
export function advance(to: MoveStep | 4, missing: readonly MoveMissing[]): Advance {
	const blocking = ASKED_IN.find(([input, step]) => step < to && missing.includes(input))
	return blocking === undefined ? { ok: true } : { ok: false, step: blocking[1], missing: blocking[0] }
}

/** The last recent target, unless it is in the open folder set (MOVE-004.34). */
export function preselectedTarget(recent: readonly string[], blocked: readonly string[]): string | null {
	const last = recent[0]
	return last === undefined || blocked.includes(last) ? null : last
}
