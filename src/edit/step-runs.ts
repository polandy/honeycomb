// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PictureId } from '../logic/picture-id.ts'
import type { EditChange, EditStep } from '../logic/undo.ts'

import { imageMember } from '../logic/image-tiers.ts'

/** One undo or redo of a step. */
interface Run {
	readonly photos: ReadonlySet<PictureId>
	hasFailed: boolean
	/** Closes what it said of its failure. */
	close: () => void
}

/** The undos and redos of saved edits in the order asked for, so that one behind a failed undo waits for its turn (EDIT-004.22). */
export function stepRuns() {
	/** The last run of each change. */
	const latest = new WeakMap<EditChange, Run>()
	/** The undos that are not answered yet. */
	const undos = new Set<Run>()

	/** Begins an undo (`back`) or a redo of the step and closes what an earlier one said. */
	function begin({ changes }: EditStep, back: boolean) {
		const run: Run = { photos: new Set(changes.map(({ picture }) => imageMember(picture).fileId)), hasFailed: false, close: () => undefined }
		const replaced = new Set(changes.flatMap((change) => latest.get(change) ?? []))
		replaced.forEach(({ close }) => close())
		const ahead = back ? [...undos].filter((undo) => !replaced.has(undo) && [...undo.photos].some((photo) => run.photos.has(photo))) : []
		changes.forEach((change) => latest.set(change, run))
		replaced.forEach((undo) => undos.delete(undo))
		if (back) {
			undos.add(run)
		}
		return {
			/** Whether an undo asked for before it, on one of its photos, failed: the newer edit still stands. */
			isHeldBack: () => ahead.some(({ hasFailed }) => hasFailed),
			/** Whether the step was not asked for again since. */
			isLatest: () => changes.every((change) => latest.get(change) === run),
			/** Notes how it went. */
			end: (isDone: boolean) => {
				run.hasFailed = !isDone
				undos.delete(run)
			},
			/** Keeps what closes the message of its failure. */
			said: (close: () => void) => void (run.close = close),
		}
	}

	return { begin }
}
