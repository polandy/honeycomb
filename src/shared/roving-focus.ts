// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ref } from 'vue'
import { listStep } from '../logic/roving-keys.ts'

/** The attribute that marks an item of a roving list. */
export const ROVING_ITEM = 'data-roving-item'

/** One Tab stop for a list: the arrow keys, Home and End move the focus between its items (LOUPE-005.12). */
export function useRovingFocus() {
	const active = ref(0)
	return {
		/** The tabindex of item `index`: 0 for the one the Tab key reaches, -1 for the rest. */
		tabindex: (index: number) => (index === active.value ? 0 : -1),
		/** Starts again at the first item, e.g. when the list changed. */
		reset: () => void (active.value = 0),
		/** The keydown of the list: moves the focus to the item the key names. */
		onKeydown(event: KeyboardEvent): void {
			const list = event.currentTarget
			if (!(list instanceof HTMLElement)) {
				return
			}
			const items = [...list.querySelectorAll<HTMLElement>(`[${ROVING_ITEM}]`)]
			const from = items.findIndex((item) => event.target instanceof Node && item.contains(event.target))
			const next = from < 0 ? null : listStep(event.key, from, items.length)
			if (next === null) {
				return
			}
			event.preventDefault()
			active.value = next
			items[next]!.focus()
		},
	}
}
