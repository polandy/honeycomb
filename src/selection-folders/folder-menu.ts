// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderMenuExtension } from '../folders/folder-menu-entry.ts'
import type { Candidate } from './selection-folders-api.ts'

import { shallowRef } from 'vue'
import { logger } from '../shared/logger.ts'
import { MENU_STATE, selectionMenuState } from './folder-menu-state.ts'
import { checkAsSelectionText, looksLikeOneText, readOnlyFolderText, selectionInsideText } from './selection-folders-text.ts'

/** How the page opens from a folder menu: with only that folder ticked, or filtered to the candidates inside it (SELFOLDERS-001.13). */
export interface ScopeStart {
	readonly path: string
	readonly mode: typeof SCOPE_START[keyof typeof SCOPE_START]
}

/** How the scope page starts: only the folder ticked, or the candidates inside it shown. */
export const SCOPE_START = { ONLY: 'only', INSIDE: 'inside' } as const

/** The module's entry of the folder menu on *Folders*; the candidates are read once, when a menu first opens (SELFOLDERS-001.13). */
export function useSelectionFolderMenu(candidates: () => Promise<Candidate[]>, open: (start: ScopeStart) => void): FolderMenuExtension {
	const known = shallowRef<readonly Candidate[] | null>(null)
	let reading = false
	const failed = shallowRef(false)

	return {
		prepare() {
			if (known.value !== null || reading) {
				return
			}
			reading = true
			candidates().then((found) => {
				known.value = found
				failed.value = false
			}).catch((error: unknown) => {
				failed.value = true
				logger.error('Could not read the selection-folder candidates for the folder menu.', { error })
			}).finally(() => {
				reading = false
			})
		},
		entry(folder) {
			if (known.value === null && !failed.value && folder.photos > 0) {
				return { label: '', badge: null, disabledReason: null, pending: true, run: () => undefined }
			}
			const state = selectionMenuState(folder, known.value)
			if (state.kind === MENU_STATE.HIDDEN) {
				return null
			}
			const start: ScopeStart = { path: folder.path, mode: state.kind === MENU_STATE.INSIDE ? SCOPE_START.INSIDE : SCOPE_START.ONLY }
			return {
				label: state.kind === MENU_STATE.INSIDE ? selectionInsideText(state.count) : checkAsSelectionText(),
				badge: state.kind === MENU_STATE.CHECK && state.badge ? looksLikeOneText() : null,
				disabledReason: state.disabled ? readOnlyFolderText() : null,
				run: () => {
					if (!state.disabled) {
						open(start)
					}
				},
			}
		},
	}
}
