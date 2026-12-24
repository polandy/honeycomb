// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from './schema.ts'

import { normalOrientation } from '../orientation.ts'
import { UNDO_LIMIT } from '../undo.ts'
import { createHistory } from './history.ts'
import { equalSettings } from './schema.ts'

const CHANGE_LABEL = 'Change'

/** What an open edit changes: the settings, and the EXIF orientation the photo is shown in, on which their crop lies. */
export interface EditState {
	readonly settings: EditSettings
	readonly orientation: number
}

/** Whether two states of a picture look the same. */
export function sameState(a: EditState, b: EditState, source: SourceFacts): boolean {
	return a.orientation === b.orientation && equalSettings(a.settings, b.settings, source)
}

/** The state of one open edit: the working and the saved settings and orientation, and the steps between them. */
export function createSession(savedSettings: EditSettings, source: SourceFacts, savedOrientation = normalOrientation()) {
	const saved: EditState = { settings: savedSettings, orientation: savedOrientation }
	let working = saved
	let history = started()
	// The state before the open gesture; null outside one.
	let before: EditState | null = null
	let gestureLabel = CHANGE_LABEL

	/** A history that holds only the saved edit. */
	function started() {
		const fresh = createHistory<EditState>(UNDO_LIMIT)
		fresh.commit(saved)
		return fresh
	}

	/** Makes the working state one step, unless it looks like the one before it. */
	function record(label: string, from: EditState): void {
		if (!sameState(from, working, source)) {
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

	/** Shows the state of an undone or redone step; false when there was none. */
	function show(move: () => { readonly settings: EditState } | null): boolean {
		gestureEnd()
		const step = move()
		working = step?.settings ?? working
		return step !== null
	}

	/** Runs an action on the settings and the orientation as one step. */
	function applyState(label: string, action: (state: EditState) => EditState): void {
		gestureEnd()
		const from = working
		working = action(from)
		record(label, from)
	}

	return {
		/** Whether saving would change the look. */
		get dirty(): boolean {
			return !sameState(saved, working, source)
		},
		/** Takes new settings: part of the open gesture, else a step of its own. */
		change(next: EditSettings): void {
			const from = working
			working = { ...from, settings: next }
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
		/** Runs an action such as Auto, Paste or Reset as one step; the photo stays as it is turned. */
		apply(label: string, action: (settings: EditSettings) => EditSettings): void {
			applyState(label, (state) => ({ ...state, settings: action(state.settings) }))
		},
		applyState,
		/** Goes one step back; false at the start. */
		undo: (): boolean => show(() => history.undo()),
		/** Goes one undone step forward; false when there is none. */
		redo: (): boolean => show(() => history.redo()),
		/** The settings as they are now, what Done saves. */
		result: (): EditSettings => working.settings,
		/** The settings and the orientation as they are now. */
		state: (): EditState => working,
		/** Discards every change and step, and returns the saved settings. */
		cancel(): EditSettings {
			working = saved
			before = null
			history = started()
			return saved.settings
		},
	}
}
