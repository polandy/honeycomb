// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { WEBKIT } from './webkit.ts'

/** The shared column of the title row and the page (STATS-001.73). */
const PAGE_WIDTH = 1040
const TOLERANCE_PX = 1
const HEIGHT = 900

const PAGES = [
	{ path: 'similarity', title: 'Similarity', column: '.similarity-view', back: 'button' },
	{ path: 'duplicates', title: 'Duplicates', column: '.duplicates', back: 'button' },
	{ path: 'orphaned-sidecars', title: 'Orphaned sidecars', column: '.orphaned-sidecars', back: 'button' },
] as const

for (const { path, title, column, back: backRole } of PAGES) {
	for (const width of [1440, 390]) {
		// spec: STATS-001.88
		test(`${title} shares one centred column with its title row at ${width} px ${WEBKIT}`, async ({ page }) => {
			await page.setViewportSize({ width, height: HEIGHT })
			await page.goto(`/index.php/apps/honeycomb/${path}`)
			const row = page.locator('.page-title-row:visible')
			const back = row.getByRole(backRole, { name: 'Back to the cull' })
			await expect(back).toBeVisible()

			const heading = await row.getByRole('heading', { name: title }).evaluate((element) => {
				const range = document.createRange()
				range.selectNodeContents(element)
				const { left, right, top, bottom } = range.getBoundingClientRect()
				return { left, right, top, bottom }
			})
			const link = (await back.boundingBox())!
			expect(link.x, 'Back to the cull right of the title').toBeGreaterThanOrEqual(heading.right)
			const centre = link.y + link.height / 2
			expect(centre, 'Back to the cull on the title line').toBeGreaterThanOrEqual(heading.top)
			expect(centre).toBeLessThanOrEqual(heading.bottom)

			const rowBox = (await row.boundingBox())!
			const columnBox = (await page.locator(column).boundingBox())!
			expect(columnBox.width).toBeLessThanOrEqual(PAGE_WIDTH)
			expect(Math.abs(rowBox.x - columnBox.x), 'row and column start together').toBeLessThanOrEqual(TOLERANCE_PX)
			expect(Math.abs(rowBox.width - columnBox.width), 'row and column are as wide').toBeLessThanOrEqual(TOLERANCE_PX)
			if (width > PAGE_WIDTH) {
				const content = (await page.locator('.app-content').boundingBox())!
				const gaps = (content.x + content.width - columnBox.x - columnBox.width) - (columnBox.x - content.x)
				expect(Math.abs(gaps), 'the column is centred').toBeLessThanOrEqual(TOLERANCE_PX)
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
		})
	}
}
