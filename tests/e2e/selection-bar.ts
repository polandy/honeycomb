// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

/** Opens a selection-bar action by touch or click: its button, or its entry in More where the row is short (GRID-003.22). */
export async function pressBarAction(page: Page, name: string, how: 'tap' | 'click' = 'click'): Promise<void> {
	const bar = page.locator('.selection-bar')
	const direct = bar.getByRole('button', { name, exact: true })
	if (await direct.isVisible()) {
		await direct[how]()
		return
	}
	await bar.getByRole('button', { name: 'More', exact: true })[how]()
	await page.getByRole('menuitem', { name, exact: true })[how]()
}

/** Rates the selection with the bar's stars, or through its one rating button where the row folded them (GRID-003.22). */
export async function rateSelection(page: Page, stars: number): Promise<void> {
	const bar = page.locator('.selection-bar')
	const star = page.getByRole('button', { name: stars === 1 ? 'Rate 1 star' : `Rate ${stars} stars`, exact: true })
	const folded = bar.getByRole('button', { name: /^Rating/ })
	await star.or(folded).first().waitFor()
	if (!await star.isVisible()) {
		await folded.click()
	}
	await star.click()
}
