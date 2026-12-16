// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The key that confirms a dialog. */
export const ENTER_KEY = 'Enter'

/** The elements that keep their own keys: a field takes the letters, a button or link takes `Enter`. */
const TYPING_TARGETS = 'input, textarea, select, [contenteditable]'
const PRESSING_TARGETS = 'button, a, summary'

/** Whether the key press came from a field, and whether from a button or link, which keep their own keys (MOVE-005.4). */
export function keyOrigin(event: KeyboardEvent): { typing: boolean, pressing: boolean } {
	const element = event.target instanceof HTMLElement ? event.target : null
	return { typing: (element?.closest(TYPING_TARGETS) ?? null) !== null, pressing: (element?.closest(PRESSING_TARGETS) ?? null) !== null }
}
