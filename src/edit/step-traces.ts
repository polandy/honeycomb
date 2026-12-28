// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditChange } from '../logic/undo.ts'
import type { SidecarTrace } from '../logic/xmp/edit-take-back.ts'

type Traces = readonly SidecarTrace[]
/** What the writes of a change did to the sidecars: `done` its saves, `undone` its undos; undefined where that is not known. */
type Log = Record<'done' | 'undone', Traces | undefined>

/** What undo and redo of each saved change take back: undo what the save or redo before it did, redo what the undo did (EDIT-004.13). */
export function stepTraces() {
	const logs = new WeakMap<EditChange, Log>()
	const logOf = (change: EditChange): Log => logs.get(change) ?? { done: change.traces, undone: change.undone }
	return {
		/** What the undo of the change, or its redo, takes back; undefined where the edit is written whole. */
		toTakeBack: (change: EditChange, back: boolean): Traces | undefined => (back ? logOf(change).done : logOf(change).undone),
		/** Notes what the undo or redo did; a failed one keeps what it was to take back, for another try. */
		note: (change: EditChange, back: boolean, traces: Traces, isDone: boolean) => {
			const { done, undone } = logOf(change)
			const [from, into] = back ? [done, undone] : [undone, done]
			const [left, more] = [isDone ? [] : from, [...(into ?? []), ...traces]]
			logs.set(change, back ? { done: left, undone: more } : { done: more, undone: left })
		},
	}
}
