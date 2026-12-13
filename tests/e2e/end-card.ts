// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

/** The end card's buttons in order, each by its label, else its text without the key caps. */
export function endCardButtons(card: Locator): Promise<string[]> {
	return card.locator('.end-card-actions button').evaluateAll((buttons) => buttons.map((button) => {
		const label = button.getAttribute('aria-label')
		if (label !== null) {
			return label
		}
		const copy = button.cloneNode(true) as HTMLElement
		copy.querySelectorAll('kbd').forEach((cap) => cap.remove())
		return copy.textContent!.replace(/\s+/g, ' ').trim()
	}))
}
