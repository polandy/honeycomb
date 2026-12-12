// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const PREVIEWS = '**/api/v1/image?*'

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: GRID-001.23
test('shows a failed preview as a broken tile and loads it again on a tap', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Failed ${randomUUID().slice(0, 8)}`
	await putSettings(page, { sidecarWrite: 'off' })
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await page.route(PREVIEWS, (route) => route.fulfill({ status: 500 }))
	await cullFolder(page, folder)

	const tile = page.getByRole('gridcell', { name: /IMG_0001/ })
	await expect(tile).toHaveClass(/photo-tile--failed/)
	await expect(tile).toContainText('IMG_0001')
	await expect(tile).toHaveAttribute('aria-label', /Preview failed to load/)
	await tile.screenshot({ path: testInfo.outputPath('failed-tile.png') })
	await page.keyboard.press('p')
	await expect(tile).toHaveAttribute('aria-label', /Picked/)

	await page.unroute(PREVIEWS)
	await tile.click()
	await expect(tile.locator('img')).toBeVisible()
	await expect(tile).not.toHaveClass(/photo-tile--failed/)
	await tile.click()
	await expect(page.getByRole('dialog', { name: /IMG_0001/ }).or(page.locator('.photo-loupe'))).toBeVisible()
})

// spec: GRID-001.23, LOUPE-001.39, DELETE-002.50
test('shows a photo whose preview the server cannot render as a No preview tile, its original in the loupe', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `No preview ${randomUUID().slice(0, 8)}`
	await putSettings(page, { sidecarWrite: 'off' })
	await resetViewState(page)
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await page.route(PREVIEWS, (route) => (/[?&]size=0(&|$)/.test(route.request().url()) ? route.continue() : route.fulfill({ status: 404 })))
	await cullFolder(page, folder)

	const tile = page.getByRole('gridcell', { name: /IMG_0001/ })
	await expect(tile).toHaveClass(/photo-tile--failed/)
	await expect(tile).toContainText('JPG')
	await expect(tile).toContainText('No preview')
	await tile.screenshot({ path: testInfo.outputPath('no-preview-tile.png') })
	await tile.click()
	await expect(tile).toHaveClass(/photo-tile--failed/)
	await tile.click()

	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const original = loupe.getByRole('img', { name: 'IMG_0001' })
	await expect(original).toHaveAttribute('src', /[?&]size=0(&|$)/)
	await expect(original).toHaveJSProperty('complete', true)
	expect(await original.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('x')
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()

	await page.getByRole('button', { name: 'Review rejects: 1' }).click()
	const review = page.getByRole('dialog', { name: 'Review rejects' })
	const reject = review.getByRole('button', { name: /^IMG_0001/ })
	await expect(reject).toContainText('No preview')
	await reject.screenshot({ path: testInfo.outputPath('no-preview-reject.png') })
	await reject.click()
	await expect(reject).toBeHidden()
})
