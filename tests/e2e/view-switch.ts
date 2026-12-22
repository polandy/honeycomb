// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

/** The navigation, opened by its toggle where it is closed. */
export async function openNavigation(page: Page): Promise<Locator> {
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	return page.getByRole('navigation', { name: 'honeycomb navigation' })
}

/** Presses the navigation's entry of the view. */
export async function switchView(page: Page, view: 'Browse' | 'Cull'): Promise<void> {
	await (await openNavigation(page)).getByRole('link', { name: view, exact: true }).click()
}
