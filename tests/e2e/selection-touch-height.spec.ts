// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'

const TOUCH_TARGET_PX = 44
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_PHONE_SHOTS
/** A pixel of rounding is no shortfall. */
const ROUNDING_PX = 0.5
const VIEWPORTS = [
	{ name: 'phone 412x915', width: 412, height: 915 },
	{ name: 'iPad portrait 820x1180', width: 820, height: 1180 },
	{ name: 'iPad landscape 1180x820', width: 1180, height: 820 },
]

for (const viewport of VIEWPORTS) {
	test.describe(viewport.name, () => {
		test.use({ hasTouch: true, isMobile: true, viewport: { width: viewport.width, height: viewport.height } })

		// spec: GRID-003.22
		test('every shown selection-bar action is at least 44 px tall on touch', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			const folder = `Touch height ${randomUUID().slice(0, 8)}`
			await createFolder(page, folder)
			await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:01'))
			await upload(page, `${folder}/IMG_0001.NEF`, RAW)
			await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:02'))
			await cullFolder(page, folder)
			await page.getByRole('button', { name: 'Select', exact: true }).click()
			for (const cell of await page.getByRole('gridcell').all()) {
				await cell.click()
			}
			const bar = page.locator('.selection-bar')
			await expect(bar.getByRole('button', { name: 'Delete…', exact: true })).toBeEnabled()
			await page.evaluate(() => document.fonts.ready)
			expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)

			const heights = await bar.evaluate((element) => [...element.querySelectorAll('button')]
				.filter((button) => button.getBoundingClientRect().width > 1)
				.map((button) => ({ name: button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '', height: button.getBoundingClientRect().height })))
			if (SHOTS_DIR !== undefined) {
				await page.screenshot({ path: `${SHOTS_DIR}/selection-touch-${viewport.width}x${viewport.height}.png`, animations: 'disabled' })
			}
			expect(heights.length).toBeGreaterThan(0)
			for (const { name, height } of heights) {
				expect(height, `${name} height`).toBeGreaterThanOrEqual(TOUCH_TARGET_PX - ROUNDING_PX)
			}
		})
	})
}
