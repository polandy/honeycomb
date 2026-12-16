// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const WIDTHS = [1280, 1440, 1920]
// scrollWidth rounds up and clientWidth rounds down, so whole text can differ by one pixel.
const SUBPIXEL = 1
const NAVIGATION_TOGGLE = '.app-navigation-toggle'

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const width of WIDTHS) {
	test.describe(`at ${width} px`, () => {
		test.use({ viewport: { width, height: 900 } })

		// spec: BROWSE-001.16, GRID-001.34
		test('shows the open folder and subfolders in the Library panel and the breadcrumb whole, though the library holds no tree', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			await putSettings(page, { libraryRoots: [] })
			const root = `Family ${randomUUID().slice(0, 8)}`
			await createFolder(page, root)
			await createFolder(page, `${root}/2025`)
			await createFolder(page, `${root}/2025/June`)
			await upload(page, `${root}/2025/IMG_0001.jpg`, JPEG)
			await upload(page, `${root}/2025/June/IMG_0002.jpg`, JPEG)

			await cullFolder(page, `${root}/2025`, true)
			await expect(page.getByRole('gridcell')).toHaveCount(2)
			await expect(page.locator(NAVIGATION_TOGGLE)).toBeVisible()

			const panel = page.getByRole('complementary', { name: 'Folder tree' })
			await expect(panel).toContainText('2025 + subfolders')
			await expect(panel).not.toContainText('No folders here.')
			await expect(panel.getByRole('switch', { name: 'Include subfolders' })).toBeChecked()

			await page.screenshot({ path: testInfo.outputPath(`open-set-${width}.png`), animations: 'disabled' })
			await page.evaluate(() => document.fonts.ready)
			const leaf = page.locator('.grid-toolbar__leaf')
			await expect(leaf).toHaveText('2025 + subfolders')
			const leafWidths = await leaf.evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }))
			expect(leafWidths.client).toBeGreaterThan(0)
			expect(leafWidths.scroll - leafWidths.client, JSON.stringify(leafWidths)).toBeLessThanOrEqual(SUBPIXEL)
			const set = page.locator('.grid-toolbar__set')
			expect(await set.evaluate((element, slack) => element.scrollWidth - element.clientWidth <= slack, SUBPIXEL)).toBe(true)
			// The parents show whole enough, or not at all, never as a clipped sliver.
			const parents = page.locator('.grid-toolbar__parents')
			if (await parents.isVisible()) {
				expect(await parents.evaluate((element, slack) => element.scrollWidth - element.clientWidth <= slack, SUBPIXEL)).toBe(true)
			}
		})
	})
}
