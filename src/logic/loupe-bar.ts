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
	/** Whether the loupe is in landscape with a coarse pointer, where today's edge buttons stay. */
	readonly edges: boolean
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
	/** The bar, the *Pick* toggle and the status line; false keeps today's flag buttons and toast. */
	readonly bar: boolean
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
	return {
		bar: state.layout === 'rejectNext' && state.cull && !state.edges,
		undo: state.canUndo,
		reject: decides,
		rejectPressed: state.flag === 'rejected',
		rejectActs: decides && state.painted,
		next: photo,
		pick: decides,
		pickPressed: state.flag === 'picked',
	}
}
