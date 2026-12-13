// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

/** The end card's buttons in order, each by its label, else its text outside `aria-hidden`, word by word. */
export function endCardButtons(card: Locator): Promise<string[]> {
	return card.locator('.end-card-actions button').evaluateAll((buttons) => buttons.map((button) => {
		const label = button.getAttribute('aria-label')
		if (label !== null) {
			return label
		}
		const copy = button.cloneNode(true) as HTMLElement
		copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
		const words: string[] = []
		const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT)
		while (walker.nextNode() !== null) {
			words.push(walker.currentNode.textContent ?? '')
		}
		return words.join(' ').replace(/\s+/g, ' ').trim()
	}))
}
