// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FunctionDirective } from 'vue'
import type { TipAttributes } from '../shared/tooltip-flow.ts'

const ARIA_DISABLED = 'aria-disabled'
const TIP_KEY = 'data-tip-key'

/** Marks the control inside a component that passes no attribute on to it; its own `disabled` would take the focus away. */
export function setAriaDisabled(control: Element | null | undefined, disabled: boolean): void {
	control?.setAttribute(ARIA_DISABLED, String(disabled))
}

/** Gives the button of an NcActionButton its tooltip, which says why it cannot run, and its state. */
export const vEntry: FunctionDirective<HTMLElement, { readonly tip: TipAttributes, readonly blocked: boolean }> = (item, { value }) => {
	const button = item.querySelector(':scope > button')
	setAriaDisabled(button, value.blocked)
	// The key of a tooltip that names only the reason now.
	button?.removeAttribute(TIP_KEY)
	Object.entries(value.tip).forEach(([name, text]) => button?.setAttribute(name, text))
}
