// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'

/** A tablet in landscape, where the open navigation narrows the content (#237). */
const TABLET_LANDSCAPE = { width: 1180, height: 820 }

const PAGES = [
	{ path: 'similarity', title: 'Similarity' },
	{ path: 'duplicates', title: 'Duplicates' },
	{ path: 'orphaned-sidecars', title: 'Orphaned sidecars' },
	{ path: 'statistics', title: 'Statistics' },
] as const

for (const { path, title } of PAGES) {
	// spec: APP-001.22
	test(`${title} shows its whole title on a tablet in landscape`, async ({ page }) => {
		await page.setViewportSize(TABLET_LANDSCAPE)
		await page.goto(`/index.php/apps/honeycomb/${path}`)
		const toggle = page.locator('.app-navigation-toggle')
		if (await page.locator('.app-navigation--closed').count() > 0) {
			await toggle.click()
		}
		await expect(page.locator('.app-navigation--closed')).toHaveCount(0)
		const heading = page.locator('.page-title-row:visible').getByRole('heading', { name: title })
		await expect(heading).toBeVisible()

		const box = (await heading.boundingBox())!
		expect(box.x, 'the title starts inside the viewport').toBeGreaterThanOrEqual(0)
		expect(box.x + box.width, 'the title ends inside the viewport').toBeLessThanOrEqual(TABLET_LANDSCAPE.width)
		expect(await heading.evaluate((element) => element.scrollWidth <= element.clientWidth), 'the title text is not clipped').toBe(true)

		const toggleBox = (await toggle.boundingBox())!
		expect(box.x, 'the title starts right of the navigation toggle').toBeGreaterThanOrEqual(toggleBox.x + toggleBox.width)

		const covering = await heading.evaluate((element) => {
			const { left, top, height } = element.getBoundingClientRect()
			const hit = document.elementFromPoint(left + 2, top + height / 2)
			return hit !== null && !element.contains(hit) ? hit.className : null
		})
		expect(covering, 'nothing covers the start of the title').toBeNull()
	})
}
