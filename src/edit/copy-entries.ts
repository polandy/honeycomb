// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { TipAttributes } from '../shared/tooltip-flow.ts'
import type { CopyActions } from './edit-button.ts'
import type { EditClipboard } from './edit-clipboard.ts'

import { COPY_COMMANDS } from '../logic/hotkeys.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { copySettingsText, copyToNextText, lastPhotoText, nextNotEditableText, nothingCheckedText, nothingCopiedText, pasteSettingsText } from './copy-text.ts'
import { checkedCount } from './edit-clipboard.ts'
import { RENDERED } from './session-state.ts'

/** One of the three actions, as the rail and the ⋮ menus show it. */
export interface CopyEntry {
	readonly label: string
	readonly glyph: 'copySettings' | 'paste' | 'copyNext'
	/** The label with its key, or why the action cannot run. */
	readonly tip: TipAttributes
	readonly blocked: boolean
	/** Whether it opens a dialog. */
	readonly opensDialog: boolean
	/** Does nothing while blocked. */
	run(): void
}

/** *Copy settings*, *Paste settings* and *Copy to next* in their order; `waitText` says why none can run now. */
export function copyEntries(actions: CopyActions, waitText: string | null = null): readonly CopyEntry[] {
	const entry = (glyph: CopyEntry['glyph'], label: string, act: () => void, { why = null, key, opensDialog = false }: { readonly why?: string | null, readonly key?: string | undefined, readonly opensDialog?: boolean }): CopyEntry => {
		const reason = waitText ?? why
		return { label, glyph, tip: reason === null ? tip(label, key) : tip(reason), blocked: reason !== null, opensDialog, run: () => reason === null && act() }
	}
	return [
		entry('copySettings', copySettingsText(), actions.copy, { key: keyCap(COPY_COMMANDS.c), opensDialog: true }),
		entry('paste', pasteSettingsText(), actions.paste, { why: actions.pasteBlocked.value, key: keyCap(COPY_COMMANDS.v) }),
		entry('copyNext', copyToNextText(), actions.copyNext, { why: actions.nextBlocked.value }),
	]
}

/** Why nothing can be pasted onto the shown photo. */
export function pasteBlockedText(clipboard: EditClipboard): string | null {
	return clipboard.clip.value === null ? nothingCopiedText() : null
}

/** Why the settings cannot go to the next photo (EDIT-006.10). */
export function nextBlockedText(clipboard: EditClipboard, next: Picture<ListingEntry> | undefined, mayEdit: (picture: Picture<ListingEntry>) => boolean): string | null {
	if (next === undefined) {
		return lastPhotoText()
	}
	if (!mayEdit(next)) {
		return nextNotEditableText()
	}
	return checkedCount(clipboard.selection.value, RENDERED.kind) === 0 ? nothingCheckedText() : null
}
