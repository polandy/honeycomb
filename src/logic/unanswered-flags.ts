// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagState } from './flag-settle.ts'
import type { FlagChange } from './lookalike-flags.ts'
import type { PictureId } from './picture-id.ts'

import { sameState } from './lookalike-flags.ts'

/** A picture's flag as last known saved with the number of that save, the latest state given, and its unanswered saves. */
interface PictureFlags {
	saved: FlagState
	savedBy: number
	latest: FlagState
	open: number
	lost: boolean
}

/** Keeps per picture the last flag known to be saved, so steps not saved go back to it and never to a flag in between, whatever the order of the answers (LOUPE-005.17). */
export function unansweredFlags() {
	const pictures = new Map<PictureId, PictureFlags>()
	let last = 0

	/** Notes the save of a step's changes and answers its number. */
	function sent(changes: readonly FlagChange[]): number {
		const number = ++last
		for (const { target, before, after } of changes) {
			const picture = pictures.get(target.fileId) ?? { saved: before, savedBy: 0, latest: after, open: 0, lost: false }
			picture.latest = after
			picture.open += 1
			pictures.set(target.fileId, picture)
		}
		return number
	}

	/** Settles the save; answers what to put back, from the latest state given to the saved one, once a picture's last save answered. */
	function answered(changes: readonly FlagChange[], number: number, lost: readonly FlagChange[]): FlagChange[] {
		return changes.flatMap((change) => {
			const picture = pictures.get(change.target.fileId)!
			picture.open -= 1
			if (lost.includes(change)) {
				picture.lost = true
			} else if (number > picture.savedBy) {
				picture.saved = change.after
				picture.savedBy = number
			}
			if (picture.open > 0) {
				return []
			}
			pictures.delete(change.target.fileId)
			return picture.lost && !sameState(picture.saved, picture.latest) ? [{ target: change.target, before: picture.saved, after: picture.latest }] : []
		})
	}

	return { sent, answered }
}
