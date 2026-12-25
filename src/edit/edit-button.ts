// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InjectionKey, Ref } from 'vue'

import { inject, provide } from 'vue'

/** What *Paste settings* and *Copy to next* do on the shown photo, each with why it cannot run, null when it can (EDIT-006.10, .11). */
export interface CopyActions {
	readonly pasteBlocked: Readonly<Ref<string | null>>
	readonly nextBlocked: Readonly<Ref<string | null>>
	/** Opens the dialog of *Copy settings*. */
	copy(): void
	paste(): void
	copyNext(): void
}

/** The loupe's way into Edit, which its flag buttons and its ⋮ menu show. */
export interface EditEntry {
	/** Whether the loupe's source offers Edit, so the button keeps its place on a photo that cannot be edited. */
	readonly offered: Readonly<Ref<boolean>>
	/** Whether the shown photo can be edited (EDIT-004.2). */
	readonly editable: Readonly<Ref<boolean>>
	/** Whether the loupe's bar has no room for the button, so the ⋮ menu holds it. */
	readonly inMenu: Readonly<Ref<boolean>>
	/** Copy and paste of the shown photo's settings. */
	readonly copying: CopyActions
	open(): void
	/** Opens the dialog of *Export* on the shown photo (EDIT-008.1). */
	exportCopy(): void
}

const EDIT_ENTRY: InjectionKey<EditEntry> = Symbol('honeycomb edit entry')

/** Offers Edit to the controls below. */
export function provideEditEntry(entry: EditEntry): void {
	provide(EDIT_ENTRY, entry)
}

/** The way into Edit; null where nothing offers it, as in the grid. */
export function useEditEntry(): EditEntry | null {
	return inject(EDIT_ENTRY, null)
}
