// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { apiHeaders, createFolder, etagOf, exists, JPEG, upload } from './files.ts'
import { occ } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1194, height: 834 } },
	'phone-390': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
	'phone-360': { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
}

test.beforeEach(() => {
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
})

test.afterEach(() => {
	occ(['config:app:delete', 'honeycomb', 'protect_originals'])
})

/** Opens a new folder of two photos in the Browse view and answers its name and the first photo's path. */
async function browseTwo(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Browse protected ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const fileId = await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, folder)
	const group = page.getByRole('group', { name: 'View' })
	if (await group.isVisible()) {
		await group.getByRole('button', { name: 'Browse' }).click()
	} else {
		await page.getByRole('button', { name: 'More', exact: true }).click()
		await page.getByRole('button', { name: 'Switch to Browse view' }).click()
	}
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
	return { folder, fileId, path: `${folder}/IMG_0001.jpg` }
}

/** Neither the page nor the app content scrolls sideways; nothing is allowlisted. */
async function expectNoSidewaysScroll(page: Page, width: number): Promise<void> {
	expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page').toBeLessThanOrEqual(width)
	expect(await page.locator('#app-content-vue').evaluate((element) => element.scrollWidth - element.clientWidth), 'content').toBeLessThanOrEqual(0)
}

for (const [device, options] of Object.entries(DEVICES)) {
	test.describe(device, () => {
		test.use(options)

		// spec: APP-001.39, DELETE-002.37, MOVE-004.31
		test('protected originals offer no file action in Browse, still reject by X and the server refuses the write', async ({ page }) => {
			const { fileId, path } = await browseTwo(page)
			const content = page.locator('#app-content-vue')
			const etag = await etagOf(page, path)
			await expectNoSidewaysScroll(page, options.viewport!.width)

			await page.getByRole('button', { name: 'More', exact: true }).click()
			await expect(page.locator('.grid-more-menu').getByRole('button', { name: 'Settings' })).toBeVisible()
			for (const name of [/Review rejects/, /Remove RAWs/, /Move picks|Move filtered/, /Move all/, /^Delete/]) {
				await expect(page.getByRole('button', { name })).toHaveCount(0)
			}
			await page.keyboard.press('Escape')
			await page.keyboard.press('Delete')
			await page.keyboard.press('m')
			await expect(page.getByRole('dialog')).toHaveCount(0)

			await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).focus()
			await page.keyboard.press('x')
			await expect(content.getByText('2 photos · 1 decided')).toBeVisible()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)

			const trashed = await page.request.post(`${API}/trash`, { data: { pictures: [[{ fileId, etag, permanent: true }]] }, headers: await apiHeaders(page) })
			expect(trashed.status()).toBe(403)
			expect(await trashed.json()).toEqual({ error: 'protected' })
			expect(await exists(page, path)).toBe(true)
			await expectNoSidewaysScroll(page, options.viewport!.width)

			await page.getByRole('button', { name: 'More', exact: true }).click()
			await page.locator('.grid-more-menu').getByRole('button', { name: 'Settings' }).click()
			await expect(page.getByRole('dialog', { name: 'Settings' }).getByText('Deleting and moving is turned off by the administrator.')).toBeVisible()
		})

		// spec: APP-001.39
		test('reports a refused decision write in Browse and takes the decision back', async ({ page }) => {
			await browseTwo(page)
			const content = page.locator('#app-content-vue')
			await page.route('**/api/v1/flags', async (route) => {
				if (route.request().method() === 'PUT') {
					await route.fulfill({ status: 500, json: { error: 'failed' } })
					return
				}
				await route.fallback()
			})

			await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).focus()
			await page.keyboard.press('x')

			await expect(page.getByText('Could not save the flag of 1 photo; it is back as it was')).toBeVisible()
			await expect(content.getByText('2 photos · 0 decided')).toBeVisible()

			await page.unroute('**/api/v1/flags')
			await page.getByRole('button', { name: 'Try again' }).click()
			await expect(content.getByText('2 photos · 1 decided')).toBeVisible()
		})
	})
}
