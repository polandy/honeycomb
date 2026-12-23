// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from './schema.ts'

/** An undone or redone step: its label and the settings to show now. */
interface HistoryStep {
	readonly label: string
	readonly settings: EditSettings
}

/** The labelled undo and redo stack of one edit; the first commit is its start. */
export function createHistory(limit: number) {
	let past: HistoryStep[] = []
	let future: HistoryStep[] = []
	let current: HistoryStep | null = null
	let label = ''

	return {
		/** Names the step the next commit makes. */
		begin(name: string): void {
			label = name
		},
		/** Adds the settings as a new step and forgets what was undone. */
		commit(settings: EditSettings): void {
			if (current !== null) {
				past = [...past, current].slice(-limit)
			}
			current = { label, settings }
			future = []
		},
		/** Goes one step back; null at the start. */
		undo(): HistoryStep | null {
			const previous = past.at(-1)
			if (current === null || previous === undefined) {
				return null
			}
			const undone = current
			past = past.slice(0, -1)
			future = [undone, ...future]
			current = previous
			return { label: undone.label, settings: previous.settings }
		},
		/** Goes one undone step forward again; null when there is none. */
		redo(): HistoryStep | null {
			const [next, ...rest] = future
			if (current === null || next === undefined) {
				return null
			}
			past = [...past, current]
			future = rest
			current = next
			return next
		},
	}
}
