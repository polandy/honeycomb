// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageView } from '../logic/browse-preset.ts'
import type { EntryWord } from '../logic/view-mode.ts'

import { SWITCH_ENTRY } from '../logic/view-mode.ts'
import { switchHereText } from './view-text.ts'

/** What the navigation's view entries show: the marked view and each entry's quiet second word. */
export interface NavigationModes {
	readonly shown: PageView | null
	readonly words: Readonly<Record<PageView, string | null>>
}

/** No view marked and no target known. */
export const NO_MODES: NavigationModes = { shown: null, words: { browse: null, cull: null } }

/** The word as shown. */
export function modeWord(word: EntryWord): string | null {
	return word === null ? null : word.kind === SWITCH_ENTRY ? switchHereText() : word.name
}
