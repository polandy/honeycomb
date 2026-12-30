// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { apiHeaders } from './files.ts'

const RUN = '/index.php/apps/honeycomb/api/v1/library/rejects/run'
const STEP = `**${RUN.replace('/index.php', '')}/step`

/** The job strip once its first line starts with `text`. */
export const deleteStrip = (page: Page, text: string): Locator => page.getByRole('button', { name: new RegExp(`^${text}`) })

/** Opens the strip whose first line starts with `text` and returns its panel, titled `title`. */
export async function openDeletePanel(page: Page, text: string, title: string): Promise<Locator> {
	await deleteStrip(page, text).click()
	const panel = page.getByRole('dialog', { name: title, exact: true })
	await expect(panel).toBeVisible()
	return panel
}

/** Forgets the user's delete run, so its strip is not on the next test's screen. */
export async function forgetDeleteRun(page: Page): Promise<void> {
	const forgotten = await page.request.delete(RUN, { headers: await apiHeaders(page) })
	expect(forgotten.ok(), await forgotten.text()).toBe(true)
}

/** Holds the page's steps of the delete run until `release`, so nothing moves before. */
export async function holdSteps(page: Page): Promise<{ held: Promise<void>, release: () => void }> {
	let release = (): void => {}
	const released = new Promise<void>((resolve) => (release = resolve))
	let arrived = (): void => {}
	const held = new Promise<void>((resolve) => (arrived = resolve))
	await page.route(STEP, async (route) => {
		arrived()
		await released
		await route.continue()
	})
	return { held, release }
}
