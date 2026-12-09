// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, pickLabel, upload } from './files.ts'

// The reference devices (docs/dev/plan.md Reference devices); the phone is below the 600 px switch breakpoint.
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 900 } },
	'ipad-mini-portrait': { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
	'pixel-portrait': { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true },
}
const CULL_COUNT = '1 of 2 photos decided · 1 photo shown'
/** A phone's toolbar words the progress without "photos" (GRID-001.30). */
const PHONE_CULL_COUNT = '1 of 2 decided · 1 photo shown'
const BROWSE_COUNT = '2 photos · 1 decided'

/** Culls a new folder with a rejected IMG_0001 and an undecided IMG_0002. */
async function cullRejectedPair(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Browse ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, pickLabel(1))
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	return grid
}

/** Switches the view, by the toolbar group where it shows, else by the ⋯ menu. */
async function switchTo(page: Page, view: 'Browse' | 'Cull') {
	const group = page.getByRole('group', { name: 'View' })
	if (await group.isVisible()) {
		await group.getByRole('button', { name: view }).click()
		return
	}
	await page.getByRole('button', { name: 'More', exact: true }).click()
	await page.getByRole('button', { name: `Switch to ${view} view` }).click()
}

for (const [device, options] of Object.entries(DEVICES)) {
	test.describe(device, () => {
		test.use(options)
		const cullCount = device === 'pixel-portrait' ? PHONE_CULL_COUNT : CULL_COUNT

		// spec: BROWSE-002.1, BROWSE-002.2, BROWSE-002.4, BROWSE-002.6, GRID-002.16
		test('switches to Browse and back, showing the rejected photo and a count line in Browse', async ({ page }, testInfo) => {
			const grid = await cullRejectedPair(page)
			const content = page.locator('#app-content-vue')
			await expect(content.getByText(cullCount, { exact: true })).toBeVisible()
			await page.screenshot({ path: testInfo.outputPath(`cull-${device}.png`) })

			await switchTo(page, 'Browse')

			await expect(grid.getByRole('gridcell')).toHaveCount(2)
			await expect(grid.getByRole('gridcell', { name: 'IMG_0001, JPG only' })).toBeVisible()
			await expect(content.getByText(BROWSE_COUNT)).toBeVisible()
			await expect(page.getByText('Browse view: every photo, stays on the photo')).toBeVisible()
			await expect(content.locator('.cull-progress')).toHaveCount(0)
			await page.screenshot({ path: testInfo.outputPath(`browse-${device}.png`) })

			await switchTo(page, 'Cull')

			await expect(grid.getByRole('gridcell')).toHaveCount(1)
			await expect(content.getByText(cullCount, { exact: true })).toBeVisible()
		})
	})
}
