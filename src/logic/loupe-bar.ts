// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Flag } from './decision.ts'

/** What *Flag buttons* sets in the loupe: the bar *Undo*, *Reject*, *Next*, or today's *Pick*, *Unflag*, *Reject* (SETTINGS-001.40). */
export type FlagButtonsLayout = 'rejectNext' | 'pickUnflagReject'

/** The choices of *Flag buttons*, the default first. */
export const FLAG_BUTTONS_LAYOUTS: readonly FlagButtonsLayout[] = ['rejectNext', 'pickUnflagReject']

/** What the loupe's controls depend on. */
export interface LoupeBarState {
	readonly layout: FlagButtonsLayout
	/** Whether the loupe shows the Cull view of a source with an undo history. */
	readonly cull: boolean
	/** Whether the loupe is in landscape with a coarse pointer, where the controls sit at the edges. */
	readonly touchLandscape: boolean
	/** Whether *Mirror the loupe controls* is on (SETTINGS-001.41). */
	readonly mirrored: boolean
	/** The shown photo's flag, undefined where there is none. */
	readonly flag: Flag | undefined
	readonly canUndo: boolean
	/** Whether the end card shows over the last photo. */
	readonly ended: boolean
	readonly empty: boolean
	readonly readOnly: boolean
	/** Whether a preview tier of the shown photo painted. */
	readonly painted: boolean
}

/** Which controls show and which act (LOUPE-002.21–.31). */
export interface LoupeBarControls {
	/** The reject-first layout: the status line, bar or edges; false keeps today's flag buttons and toast. */
	readonly rejectFirst: boolean
	/** The bar under the rating row with the *Pick* toggle in it (LOUPE-002.21). */
	readonly bar: boolean
	/** The two edge stacks in place of the bar (LOUPE-002.22). */
	readonly edges: boolean
	/** Whether the bar and the edges are mirrored (LOUPE-002.32). */
	readonly mirrored: boolean
	readonly undo: boolean
	readonly reject: boolean
	readonly rejectPressed: boolean
	/** Whether a press of *Reject* or `X` rejects now: only once the photo painted. */
	readonly rejectActs: boolean
	readonly next: boolean
	readonly pick: boolean
	readonly pickPressed: boolean
}

/** The loupe's controls for its state: a disabled control keeps its place. */
export function loupeBarControls(state: LoupeBarState): LoupeBarControls {
	const photo = !state.empty && !state.ended
	const decides = photo && !state.readOnly
	const rejectFirst = state.layout === 'rejectNext' && state.cull
	return {
		rejectFirst,
		bar: rejectFirst && !state.touchLandscape,
		edges: rejectFirst && state.touchLandscape,
		mirrored: state.mirrored,
		undo: state.canUndo,
		reject: decides,
		rejectPressed: state.flag === 'rejected',
		rejectActs: decides && state.painted,
		next: photo,
		pick: decides,
		pickPressed: state.flag === 'picked',
	}
}
