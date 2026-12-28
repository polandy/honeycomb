// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop, EditSettings, SourceFacts } from '../logic/edit/schema.ts'
import type { EditState } from '../logic/edit/session.ts'
import type { TurnDirection } from '../logic/orientation.ts'

import { computed, readonly, ref, shallowRef } from 'vue'
import { flip, turn } from '../logic/edit/geometry.ts'
import { neutral } from '../logic/edit/schema.ts'
import { createSession, sameState } from '../logic/edit/session.ts'
import { flipOrientation, normalOrientation, rotateOrientation } from '../logic/orientation.ts'
import { UNDO_LIMIT } from '../logic/undo.ts'

const CHANGE_LABEL = 'Change'
const RESET_LABEL = 'Reset'
const AUTO_LABEL = 'Auto'
const TURN_LABEL = 'Turn'
const PASTE_LABEL = 'Paste'
const FLIP_LABEL = 'Flip'
const RESET_CROP_LABEL = 'Reset crop'
/** The edit of a photo without one; a setting it does not name is neutral. */
export const NOTHING: EditSettings = { values: {}, grayscale: false, crop: null }
/** The one kind of pixels until RAW development is there (EDIT-010). */
export const RENDERED: SourceFacts = { kind: 'rendered' }

/** What the session is given: whether a control may change it now, how Auto sets the sliders and who hears of a change. */
interface SessionStateSeams {
	readonly accepts: () => boolean
	/** The settings Auto gives, null while there is nothing to measure. */
	readonly autoOf: (settings: EditSettings) => EditSettings | null
	/** Hears each change before it shows. */
	readonly onChange: () => void
	/** Hears that Auto ran, and whether it moved a slider. */
	readonly onAuto: (moved: boolean) => void
}

/** The open edit as the screen shows it: the session of `src/logic/edit` as state, with whether undo and redo have a step. */
export function useSessionState(seams: SessionStateSeams) {
	let source = RENDERED
	let session = createSession(NOTHING, source)
	let gestureFrom: EditState | null = null
	const settings = shallowRef(NOTHING)
	const orientation = ref(normalOrientation())
	const dirty = ref(false)
	const done = ref(0)
	const undone = ref(0)
	const isDragging = ref(false)

	/** Shows what the session holds now. */
	function show() {
		settings.value = session.result()
		orientation.value = session.state().orientation
		dirty.value = session.dirty
	}

	/** Counts a step, if the photo looks other than before it. */
	function count(from: EditState): boolean {
		const moved = !sameState(from, session.state(), source)
		if (moved) {
			done.value = Math.min(UNDO_LIMIT, done.value + 1)
			undone.value = 0
		}
		return moved
	}

	/** Starts over from a saved edit, with no step. */
	function open(saved: EditSettings, facts: SourceFacts = RENDERED, savedOrientation = normalOrientation()) {
		source = facts
		session = createSession(saved, facts, savedOrientation)
		clear()
	}

	/** Forgets the steps and the open gesture. */
	function clear() {
		gestureFrom = null
		isDragging.value = false
		done.value = 0
		undone.value = 0
		show()
	}

	/** Opens a drag, whose changes become one step. */
	function gestureStart() {
		if (seams.accepts() && gestureFrom === null) {
			gestureFrom = session.state()
			session.gestureStart(CHANGE_LABEL)
			isDragging.value = true
		}
	}

	/** Closes the drag. */
	function gestureEnd() {
		if (gestureFrom !== null) {
			session.gestureEnd()
			count(gestureFrom)
			gestureFrom = null
			isDragging.value = false
			show()
		}
	}

	/** Takes new settings, part of the open drag or a step of their own. */
	function take(next: EditSettings) {
		if (!seams.accepts()) {
			return
		}
		seams.onChange()
		const from = session.state()
		session.change(next)
		if (gestureFrom === null) {
			count(from)
		}
		show()
	}

	/** Runs an action on the settings as one step; whether it moved one. */
	const apply = (label: string, next: (from: EditSettings) => EditSettings) => applyState(label, (state) => ({ ...state, settings: next(state.settings) }))

	/** Runs an action on the settings and the orientation as one step; whether it moved anything. */
	function applyState(label: string, next: (from: EditState) => EditState): boolean {
		gestureEnd()
		seams.onChange()
		const from = session.state()
		session.applyState(label, next)
		const moved = count(from)
		show()
		return moved
	}

	/** Turns or mirrors the photo together with its crop, as one step. */
	function reorient(label: string, cropOf: (crop: Crop) => Crop, orientationOf: (orientation: number) => number) {
		if (seams.accepts()) {
			applyState(label, (from) => ({ settings: { ...from.settings, crop: from.settings.crop === null ? null : cropOf(from.settings.crop) }, orientation: orientationOf(from.orientation) }))
		}
	}

	/** Goes a step back or forward. */
	function move(run: () => boolean, from: typeof done, to: typeof done) {
		gestureEnd()
		if (seams.accepts() && run()) {
			seams.onChange()
			from.value -= 1
			to.value += 1
			show()
		}
	}

	return {
		settings: computed(() => settings.value),
		/** The orientation the photo is shown in, on which the crop lies. */
		orientation: readonly(orientation),
		/** Whether saving would change the look. */
		dirty: readonly(dirty),
		canUndo: computed(() => done.value > 0),
		canRedo: computed(() => undone.value > 0),
		isDragging: readonly(isDragging),
		open,
		gestureStart,
		gestureEnd,
		/** Sets one setting. */
		change: (id: string, value: number) => take({ ...settings.value, values: { ...settings.value.values, [id]: value } }),
		toggleGrayscale: () => take({ ...settings.value, grayscale: !settings.value.grayscale }),
		/** Sets the crop, null for none. */
		changeCrop: (crop: Crop | null) => take({ ...settings.value, crop }),
		/** Turns the photo a quarter, the crop with it (EDIT-005.5). */
		turn: (direction: TurnDirection) => reorient(TURN_LABEL, (crop) => turn(crop, direction), (from) => rotateOrientation(from, direction)),
		/** Mirrors the photo left to right, the crop with it (EDIT-005.5). */
		flip: () => reorient(FLIP_LABEL, flip, flipOrientation),
		/** Takes the crop and the angle away; the turn and the flip stay (EDIT-005.6). */
		resetCrop: () => {
			if (seams.accepts()) {
				apply(RESET_CROP_LABEL, (from) => ({ ...from, crop: null }))
			}
		},
		/** Takes a pasted look, the photo turned with it, as one step (EDIT-006.8); whether it moved anything. */
		paste: (next: (from: EditState) => EditState) => seams.accepts() && applyState(PASTE_LABEL, next),
		undo: () => move(() => session.undo(), done, undone),
		redo: () => move(() => session.redo(), undone, done),
		/** Sets every setting to neutral and takes the crop away, as one step (EDIT-004.14); the photo stays as it is turned. */
		reset: () => {
			if (seams.accepts()) {
				apply(RESET_LABEL, () => neutral(source))
			}
		},
		/** Sets the Light and Colour sliders as one step (EDIT-003.1). */
		auto: () => {
			const next = seams.accepts() ? seams.autoOf(settings.value) : null
			if (next !== null) {
				seams.onAuto(apply(AUTO_LABEL, () => next))
			}
		},
		/** Takes every change back to the saved settings. */
		discard: () => {
			session.cancel()
			clear()
		},
	}
}
