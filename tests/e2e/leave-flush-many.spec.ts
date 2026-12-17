// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, flagsOf, JPEG, upload } from './files.ts'

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
	test.describe(name, () => {
		test.use({ viewport })

		// spec: XMP-008.20, XMP-008.27
		test('keeps all three quick decisions on two photos when the page is left while the first still saves', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const folder = `Leave flush many ${randomUUID().slice(0, 8)}`
			await createFolder(page, folder)
			await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
			await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
			await cullFolder(page, folder)
			// The first save never answers, so the two after it wait behind it until the page hides.
			let held = false
			await page.route('**/api/v1/flags', async (route) => {
				if (!held && route.request().method() === 'PUT') {
					held = true
					return
				}
				await route.fallback()
			})
			const first = page.getByRole('gridcell', { name: /IMG_0001/ })
			await first.focus()
			await expect(first).toBeFocused()

			const firstSave = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/v1/flags'))
			await page.keyboard.press('x')
			await page.keyboard.press('p')
			await page.keyboard.press('ArrowRight')
			await page.keyboard.press('x')
			await expect(page.locator('#content-vue[data-writes-pending]')).toBeAttached()
			await firstSave
			await page.goto('about:blank')

			await page.goto('/index.php/apps/honeycomb/')
			await expect.poll(() => flagsOf(page, folder)).toEqual({ IMG_0001: 'picked', IMG_0002: 'rejected' })
		})
	})
}
