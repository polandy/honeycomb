// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { UndoHistory } from '../logic/undo.ts'

import { readonly, shallowRef } from 'vue'
import { NO_HISTORY, pushUndo, recordStep, redoStep, undoStep } from '../logic/undo.ts'

/** Hears whether an undo was written, after each try of it. */
export type Settled = (isDone: boolean) => void

/** The cull's undo history; `apply` puts a step into effect, or takes it back when `back` and may tell `settled` how that went; undo and redo pass over a step `gone` says has nothing left to change. */
export function useCullHistory<E>(apply: (entry: E, back: boolean, settled?: Settled) => void, gone: (entry: E) => boolean = () => false) {
	let history: UndoHistory<E> = NO_HISTORY
	/** Whether a step is left to take back, for the loupe's *Undo* (LOUPE-002.25). */
	const undoable = shallowRef(false)
	/** How many decisions were recorded, which reset keeps counting (DECISIONS-002.22). */
	const recorded = shallowRef(0)
	/** When each step was recorded, by a counter. */
	const recordedAt = new Map<E, number>()
	/** Holds the history, what undo takes back always in the order recorded, also after a failed undo or a redo behind it. */
	const keep = ({ done, undone }: UndoHistory<E>) => {
		history = { done: done.toSorted((left, right) => recordedAt.get(left)! - recordedAt.get(right)!), undone }
		undoable.value = done.length > 0
	}
	/** Adds the step as the newest one. */
	const add = (entry: E) => {
		recordedAt.set(entry, recordedAt.size)
		keep(recordStep(history, entry))
	}
	/** Whose answer counts for each step: its latest undo, none once it was put again. */
	const latest = new Map<E, Settled>()

	/** Forgets every step. */
	function reset() {
		latest.clear()
		recordedAt.clear()
		keep(NO_HISTORY)
	}

	/** Puts the undone step back to its place on the undo side when its undo failed, and takes it from there once another try wrote it, for redo while no newer step is recorded (EDIT-004.22). */
	function settling(entry: E): Settled {
		let hasFailed = false
		const others = (steps: readonly E[]) => steps.filter((step) => step !== entry)
		const settled: Settled = (isDone) => {
			if (latest.get(entry) !== settled) {
				return
			}
			if (!isDone && !hasFailed) {
				keep({ done: pushUndo(history.done, entry), undone: others(history.undone) })
			} else if (isDone && hasFailed) {
				keep({ done: others(history.done), undone: history.done.at(-1) === entry ? [...history.undone, entry] : history.undone })
			}
			hasFailed = !isDone
		}
		latest.set(entry, settled)
		return settled
	}

	/** Records the step and puts it into effect; returns it, or null for none. */
	function record<S extends E>(entry: S | null): S | null {
		if (entry !== null) {
			add(entry)
			apply(entry, false)
			recorded.value++
		}
		return entry
	}

	/** Keeps a step that has already taken effect, without applying it (EDIT-004.13). */
	function note(entry: E) {
		add(entry)
	}

	/** Takes back the latest step and returns it, or null when there is none. */
	function undo(): E | null {
		let step = undoStep(history)
		while (step !== null && gone(step.entry)) {
			keep(step.history)
			step = undoStep(history)
		}
		if (step === null) {
			return null
		}
		keep(step.history)
		apply(step.entry, true, settling(step.entry))
		return step.entry
	}

	/** Puts the latest undone step into effect again and returns it, or null when there is none. */
	function redo(): E | null {
		let step = redoStep(history)
		while (step !== null && gone(step.entry)) {
			keep(step.history)
			step = redoStep(history)
		}
		if (step === null) {
			return null
		}
		keep(step.history)
		latest.delete(step.entry)
		apply(step.entry, false)
		return step.entry
	}

	return { reset, record, note, undo, redo, undoable: readonly(undoable), recorded: readonly(recorded) }
}
