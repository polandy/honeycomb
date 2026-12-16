// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CopyFlow } from '../copy/copy-flow.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { MoveFlow } from '../move/move-flow.ts'
import type { HotkeyHandlers } from '../shared/hotkeys-flow.ts'
import type { DeleteFlow } from '../trash/delete-flow.ts'

/** What the keys that delete, move and copy photos act on. */
export interface FileKeysDeps {
	readonly originalsProtected: boolean
	readonly deleting: Pick<DeleteFlow, 'review' | 'summariseShown'>
	readonly moving: Pick<MoveFlow, 'conflict' | 'openShown'>
	readonly copying: Pick<CopyFlow, 'openShown'>
	readonly selected: () => readonly Picture<ListingEntry>[]
	readonly focused: () => number
	/** The photo the loupe shows, if it is open. */
	readonly shown: () => Picture<ListingEntry> | null
	readonly toast: (message: string) => void
}

/** The keys of the files: delete, move and copy; where the originals are protected only copy (MOVE-006.26). */
export function fileKeys(deps: FileKeysDeps): HotkeyHandlers {
	const { deleting, moving, copying, selected, focused } = deps
	const copy = { copy: () => copying.openShown(selected(), focused, deps.shown()) }
	if (deps.originalsProtected) {
		return copy
	}
	const deleteShown = () => {
		const reason = moving.conflict(selected())
		if (reason === null) {
			deleting.summariseShown(selected(), focused)
		} else {
			deps.toast(reason)
		}
	}
	return { 'review-rejects': deleting.review, delete: deleteShown, move: () => moving.openShown(selected(), focused), ...copy }
}
