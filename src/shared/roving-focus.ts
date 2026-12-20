// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readonly, ref } from 'vue'
import { listStep } from '../logic/roving-keys.ts'

/** The attribute that marks an item of a roving list. */
export const ROVING_ITEM = 'data-roving-item'

/** One Tab stop for a list: the arrow keys, Home and End move the focus between its items (LOUPE-005.12). */
export function useRovingFocus() {
	const active = ref(0)
	/** The items of `list`, none when it is no element. */
	const itemsOf = (list: EventTarget | null) => (list instanceof HTMLElement ? [...list.querySelectorAll<HTMLElement>(`[${ROVING_ITEM}]`)] : [])
	/** The index of the item that holds `target`, -1 for none. */
	const indexOf = (items: readonly HTMLElement[], target: EventTarget | null) => items.findIndex((item) => target instanceof Node && item.contains(target))
	return {
		/** The index of the item that holds the Tab stop. */
		active: readonly(active),
		/** The tabindex of item `index`: 0 for the one the Tab key reaches, -1 for the rest. */
		tabindex: (index: number) => (index === active.value ? 0 : -1),
		/** Starts again at the first item, e.g. when the list changed. */
		reset: () => void (active.value = 0),
		/** The focusin of the list: a click or Tab into an item makes it the Tab stop. */
		onFocusin(event: FocusEvent): void {
			const index = indexOf(itemsOf(event.currentTarget), event.target)
			if (index >= 0) {
				active.value = index
			}
		},
		/** The keydown of the list: moves the focus to the item the key names. */
		onKeydown(event: KeyboardEvent): void {
			const items = itemsOf(event.currentTarget)
			const from = indexOf(items, event.target)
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
