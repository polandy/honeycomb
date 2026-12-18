// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The selection-folders entry of a folder menu: none, *Check as selection folder…* or *Selection folders inside (n)…* (SELFOLDERS-001.13). */
export type SelectionMenuState
	= { readonly kind: typeof MENU_STATE.HIDDEN }
		| { readonly kind: typeof MENU_STATE.CHECK, readonly badge: boolean, readonly disabled: boolean }
		| { readonly kind: typeof MENU_STATE.INSIDE, readonly count: number, readonly disabled: boolean }

/** The kinds of the selection-folders entry. */
export const MENU_STATE = { HIDDEN: 'hidden', CHECK: 'check', INSIDE: 'inside' } as const

/** The entry of the folder by its photos, whether it is rateable, and the candidates by name; null candidates while they are unread. */
export function selectionMenuState(folder: { readonly path: string, readonly photos: number, readonly rateable: boolean }, candidates: readonly { readonly path: string }[] | null): SelectionMenuState {
	const known = candidates ?? []
	const own = known.some((candidate) => candidate.path === folder.path)
	const inside = known.filter((candidate) => candidate.path.startsWith(`${folder.path}/`)).length
	if (folder.photos === 0 && inside === 0) {
		return { kind: MENU_STATE.HIDDEN }
	}
	const disabled = !folder.rateable
	return !own && inside > 0 ? { kind: MENU_STATE.INSIDE, count: inside, disabled } : { kind: MENU_STATE.CHECK, badge: own, disabled }
}
