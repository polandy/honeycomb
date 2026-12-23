// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from './schema.ts'

import { UNDO_LIMIT } from '../undo.ts'
import { createHistory } from './history.ts'
import { equalSettings } from './schema.ts'

const CHANGE_LABEL = 'Change'

/** The state of one open edit: the working and the saved settings, and the steps between them. */
export function createSession(saved: EditSettings, source: SourceFacts) {
	let working = saved
	let history = started()
	// The settings before the open gesture; null outside one.
	let before: EditSettings | null = null
	let gestureLabel = CHANGE_LABEL

	/** A history that holds only the saved edit. */
	function started() {
		const fresh = createHistory(UNDO_LIMIT)
		fresh.commit(saved)
		return fresh
	}

	/** Makes the working settings one step, unless they look like those before it. */
	function record(label: string, from: EditSettings): void {
		if (!equalSettings(from, working, source)) {
			history.begin(label)
			history.commit(working)
		}
	}

	/** Closes the open gesture, if any, as one step. */
	function gestureEnd(): void {
		if (before !== null) {
			record(gestureLabel, before)
			before = null
		}
	}

	/** Shows the settings of an undone or redone step; false when there was none. */
	function show(move: () => { readonly settings: EditSettings } | null): boolean {
		gestureEnd()
		const step = move()
		working = step?.settings ?? working
		return step !== null
	}

	return {
		/** Whether saving would change the look. */
		get dirty(): boolean {
			return !equalSettings(saved, working, source)
		},
		/** Takes new settings: part of the open gesture, else a step of its own. */
		change(next: EditSettings): void {
			const from = working
			working = next
			if (before === null) {
				record(CHANGE_LABEL, from)
			}
		},
		/** Opens a drag; its changes become one step. */
		gestureStart(label: string): void {
			if (before === null) {
				before = working
				gestureLabel = label
			}
		},
		gestureEnd,
		/** Runs an action such as Auto, Paste or Reset as one step. */
		apply(label: string, action: (settings: EditSettings) => EditSettings): void {
			gestureEnd()
			const from = working
			working = action(from)
			record(label, from)
		},
		/** Goes one step back; false at the start. */
		undo: (): boolean => show(() => history.undo()),
		/** Goes one undone step forward; false when there is none. */
		redo: (): boolean => show(() => history.redo()),
		/** The settings as they are now, what Done saves. */
		result: (): EditSettings => working,
		/** Discards every change and step, and returns the saved settings. */
		cancel(): EditSettings {
			working = saved
			before = null
			history = started()
			return saved
		},
	}
}
