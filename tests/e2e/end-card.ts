// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { switchView } from './view-switch.ts'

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

/** Switches the open cull page to Cull by the navigation's entry. */
export async function switchToCull(page: Page): Promise<void> {
	await page.locator('.grid-toolbar__row--view').waitFor({ state: 'attached' })
	await switchView(page, 'Cull')
}
