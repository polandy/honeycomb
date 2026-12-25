// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FunctionDirective } from 'vue'
import type { TipAttributes } from '../shared/tooltip-flow.ts'

const ARIA_DISABLED = 'aria-disabled'
/** What a tooltip carries only in one of its two states. */
const OPTIONAL_TIP = ['data-tip-key', 'data-tip-reason']

/** Marks the control inside a component that passes no attribute on to it; its own `disabled` would take the focus away. */
export function setAriaDisabled(control: Element | null | undefined, disabled: boolean): void {
	if (disabled) {
		control?.setAttribute(ARIA_DISABLED, String(disabled))
	} else {
		control?.removeAttribute(ARIA_DISABLED)
	}
}

/** Marks the radio inside an NcRadioGroupButton, whose attributes stay on the box around it. */
export const vRadioBlocked: FunctionDirective<HTMLElement, boolean> = (item, { value }) => setAriaDisabled(item.querySelector(':scope input'), value)

/** Gives the button of an NcActionButton its tooltip, which says why it cannot run, and its state. */
export const vEntry: FunctionDirective<HTMLElement, { readonly tip: TipAttributes, readonly blocked?: boolean }> = (item, { value }) => {
	const button = item.querySelector(':scope > button')
	setAriaDisabled(button, value.blocked ?? value.tip['data-tip-reason'] !== undefined)
	OPTIONAL_TIP.forEach((name) => button?.removeAttribute(name))
	Object.entries(value.tip).forEach(([name, text]) => button?.setAttribute(name, String(text)))
}
