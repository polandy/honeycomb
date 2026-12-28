// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { nextTick } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'

/** Marks the control the focus returns to when what opened the dialog, a menu's entry, is gone. */
export const COPY_OPENER = 'data-copy-opener'

/** The opener itself, or the button in the menu that is one. */
const OPENER_BUTTON = `button[${COPY_OPENER}], [${COPY_OPENER}] button`

/** Remembers what has the focus and gives it back once the dialog left; `screen` holds the control that stands in for a menu's entry. */
export function focusKeeper(screen: () => HTMLElement | null): () => void {
	const before = document.activeElement
	const isKept = before instanceof HTMLElement && before !== document.body && before.closest('[role="menu"]') === null
	return () => fireAndLog(nextTick().then(() => {
		const target = isKept && before.isConnected ? before : screen()?.querySelector<HTMLElement>(OPENER_BUTTON) ?? screen()
		target?.focus()
	}), 'give the focus back after copying')
}
