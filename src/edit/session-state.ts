// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings, SourceFacts } from '../logic/edit/schema.ts'

import { computed, readonly, ref, shallowRef } from 'vue'
import { equalSettings, neutral } from '../logic/edit/schema.ts'
import { createSession } from '../logic/edit/session.ts'
import { UNDO_LIMIT } from '../logic/undo.ts'

const CHANGE_LABEL = 'Change'
const RESET_LABEL = 'Reset'
const AUTO_LABEL = 'Auto'
const NOTHING: EditSettings = { values: {}, grayscale: false, crop: null }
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
	let gestureFrom: EditSettings | null = null
	const settings = shallowRef(NOTHING)
	const dirty = ref(false)
	const done = ref(0)
	const undone = ref(0)
	const isDragging = ref(false)

	/** Shows what the session holds now. */
	function show() {
		settings.value = session.result()
		dirty.value = session.dirty
	}

	/** Counts a step, if the settings look other than before it. */
	function count(from: EditSettings): boolean {
		const moved = !equalSettings(from, session.result(), source)
		if (moved) {
			done.value = Math.min(UNDO_LIMIT, done.value + 1)
			undone.value = 0
		}
		return moved
	}

	/** Starts over from saved settings, with no step. */
	function open(saved: EditSettings, facts: SourceFacts = RENDERED) {
		source = facts
		session = createSession(saved, facts)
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
			gestureFrom = session.result()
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
		const from = session.result()
		session.change(next)
		if (gestureFrom === null) {
			count(from)
		}
		show()
	}

	/** Runs an action as one step; whether it moved a setting. */
	function apply(label: string, next: (from: EditSettings) => EditSettings): boolean {
		gestureEnd()
		seams.onChange()
		const from = session.result()
		session.apply(label, next)
		const moved = count(from)
		show()
		return moved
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
		undo: () => move(() => session.undo(), done, undone),
		redo: () => move(() => session.redo(), undone, done),
		/** Sets every setting to neutral and takes the crop away, as one step (EDIT-004.14). */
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
