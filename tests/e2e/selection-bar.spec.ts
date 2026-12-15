// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

test.use({ hasTouch: true })

/** Culls a new folder of one JPEG and enters selection mode; returns the action bar. */
async function selecting(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Selection bar ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	return page.locator('.action-bar')
}

// spec: GRID-003.18
test('marks a selected tile with a 3 px accent ring and a slight darkening', async ({ page }) => {
	await selecting(page)
	const tile = page.getByRole('gridcell')
	await expect(tile).toHaveCSS('outline-style', 'none')

	await tile.click()

	await expect(tile).toHaveAttribute('aria-selected', 'true')
	await expect(tile).toHaveCSS('outline-width', '3px')
	await expect(tile).toHaveCSS('outline-style', 'solid')
	const shade = await tile.evaluate((element) => getComputedStyle(element, '::after').backgroundColor)
	expect(shade).toBe('rgba(0, 0, 0, 0.18)')
})
