// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Ref } from 'vue'
import type { InputKind } from '../logic/edit/schema.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'
import type { ViewStateApi } from '../settings/view-state-flow.ts'

import { computed, shallowRef } from 'vue'
import { copyOf } from '../logic/edit/clipboard.ts'
import { COPY_GROUPS, defaultSelection, settingsOf } from '../logic/edit/copy-selection.ts'
import { orientedSize } from '../logic/edit/geometry.ts'
import { neutral } from '../logic/edit/schema.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** The checked settings by id. */
export type CopySelection = ReadonlySet<string>

/** The settings copied from one photo, with its orientation for *Rotate* and *Flip*. */
export interface EditClip {
	readonly settings: ReturnType<typeof copyOf>
	readonly orientation: number
	/** The photo's name. */
	readonly from: string
}

/** What was copied in this session and which settings the user copies (EDIT-006.1, .11). */
export interface EditClipboard {
	/** The copied settings, null before the first copy. */
	readonly clip: Readonly<Ref<EditClip | null>>
	/** The remembered selection. */
	readonly selection: Readonly<Ref<CopySelection>>
	/** Copies the checked settings and remembers the selection for the next time. */
	copy(edit: EditWrite, from: string, selection: CopySelection): void
}

const KNOWN: ReadonlySet<string> = new Set(Object.values(COPY_GROUPS).flat().flatMap((group) => group.settings).map(({ id }) => id))

/** The checked settings of a photo's edit; one without an edit gives its neutral values. */
export function clipOf(edit: EditWrite, from: string, selection: CopySelection): EditClip {
	return { settings: copyOf(edit.settings ?? neutral(edit.source), orientedSize(edit.size, edit.orientation), selection, edit.source), orientation: edit.orientation, from }
}

/** The photo of an edit as the dialog shows it. */
export function copiedPhoto(edit: EditWrite, name: string) {
	return { name, settings: edit.settings ?? neutral(edit.source), source: edit.source, size: orientedSize(edit.size, edit.orientation), orientation: edit.orientation }
}

/** How many settings of a photo of the kind are checked. */
export function checkedCount(selection: CopySelection, kind: InputKind): number {
	return settingsOf(kind).filter(({ id }) => selection.has(id)).length
}

/** The selection of a stored view state: an unknown setting is ignored, one it does not name takes its default (LOUPE-003.12). */
function storedSelection(state: unknown): CopySelection {
	const stored = typeof state === 'object' && state !== null && 'edit_copy_selection' in state ? state.edit_copy_selection : null
	const byId = typeof stored === 'object' && stored !== null ? new Map<string, unknown>(Object.entries(stored)) : new Map<string, unknown>()
	const defaults = defaultSelection()
	return new Set([...KNOWN].filter((id) => {
		const checked = byId.get(id)
		return typeof checked === 'boolean' ? checked : defaults.has(id)
	}))
}

/** The clipboard of the page; it lives until the page closes, the selection in the user's view state. */
export function useEditClipboard(viewState: ViewStateApi): EditClipboard {
	const clip = shallowRef<EditClip | null>(null)
	const stored = shallowRef(defaultSelection())
	/** What the user chose in this session, which a late answer of the server does not replace. */
	const chosen = shallowRef<CopySelection | null>(null)
	fireAndLog(viewState.loadViewState().then((state) => {
		stored.value = storedSelection(state)
	}), 'Could not read which settings to copy; the defaults apply')

	return {
		clip,
		selection: computed(() => chosen.value ?? stored.value),
		copy: (edit, from, selection) => {
			clip.value = clipOf(edit, from, selection)
			chosen.value = new Set(selection)
			fireAndLog(viewState.saveViewState({ edit_copy_selection: Object.fromEntries([...KNOWN].map((id) => [id, selection.has(id)])) }), 'Could not save which settings to copy')
		},
	}
}
