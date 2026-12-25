// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { onMounted } from 'vue'

/** Holds the focus on a dialog's first control until the person uses the dialog, wherever a closing menu or the focus trap puts it; the result goes on the dialog. */
export function useFirstFocus(first: () => HTMLElement | null | undefined) {
	let isUsed = false
	/** From here on the focus is the person's. */
	const used = () => {
		isUsed = true
	}
	/** Puts the focus on the first control, a text field with its text selected. */
	function focus() {
		const control = first()
		control?.focus()
		if (control instanceof HTMLInputElement) {
			control.select()
		}
	}
	onMounted(focus)
	return {
		onFocusin: (event: FocusEvent) => {
			const control = first()
			if (!isUsed && control && event.target !== control) {
				focus()
			}
		},
		onKeydownCapture: used,
		onPointerdownCapture: used,
		onClickCapture: used,
	}
}
