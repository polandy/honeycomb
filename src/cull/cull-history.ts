// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { UndoHistory } from '../logic/undo.ts'

import { readonly, shallowRef } from 'vue'
import { NO_HISTORY, recordStep, redoStep, undoStep } from '../logic/undo.ts'

/** The cull's undo history; `apply` puts a step into effect, or takes it back when `back`; undo and redo pass over a step `gone` says has nothing left to change. */
export function useCullHistory<E>(apply: (entry: E, back: boolean) => void, gone: (entry: E) => boolean = () => false) {
	let history: UndoHistory<E> = NO_HISTORY
	/** Whether a step is left to take back, for the loupe's *Undo* (LOUPE-002.25). */
	const undoable = shallowRef(false)
	/** How many decisions were recorded, which reset keeps counting (DECISIONS-002.22). */
	const recorded = shallowRef(0)
	const keep = (next: UndoHistory<E>) => {
		history = next
		undoable.value = next.done.length > 0
	}

	/** Forgets every step. */
	function reset() {
		keep(NO_HISTORY)
	}

	/** Records the step and puts it into effect; returns it, or null for none. */
	function record<S extends E>(entry: S | null): S | null {
		if (entry !== null) {
			keep(recordStep(history, entry))
			apply(entry, false)
			recorded.value++
		}
		return entry
	}

	/** Keeps a step that has already taken effect, without applying it (EDIT-004.13). */
	function note(entry: E) {
		keep(recordStep(history, entry))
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
		apply(step.entry, true)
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
		apply(step.entry, false)
		return step.entry
	}

	return { reset, record, note, undo, redo, undoable: readonly(undoable), recorded: readonly(recorded) }
}
