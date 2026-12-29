// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, writesSettled } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'

const SIZES = [['tablet', { width: 744, height: 1133 }], ['phone', { width: 390, height: 844 }]] as const

// spec: DELETE-002.52
test('reads Series on the tile of a photo rejected with its series, at the size of any other tile', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Reason ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [name, time] of [['IMG_0001', '10:00:00'], ['IMG_0002', '10:00:01'], ['IMG_0003', '12:00:00']]) {
		await upload(page, `${folder}/${name}.jpg`, withCaptureTime(JPEG, `2026:11:10 ${time}`))
	}
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(3)

	await page.keyboard.press('n')
	const compare = page.getByRole('dialog', { name: /^Compare series 1 of 1/ })
	await compare.getByRole('button', { name: 'Pick this, reject the rest' }).click()
	const compared = page.getByRole('dialog', { name: 'Compare series', exact: true })
	await compared.getByRole('button', { name: 'Close' }).last().click()
	await expect(compared).toBeHidden()
	// The photo outside the series is rejected on its own.
	await page.getByRole('gridcell', { name: /^IMG_0003/ }).focus()
	await page.keyboard.press('x')
	await writesSettled(page)

	// The last decision opens the card that offers the review.
	await page.getByRole('dialog', { name: 'Cull finished' }).getByRole('button', { name: 'Review 2 rejects' }).click()
	const review = page.getByRole('dialog', { name: 'Review rejects' })
	const withSeries = review.getByRole('button', { name: /IMG_0002/ })
	const alone = review.getByRole('button', { name: /IMG_0003/ })
	await expect(withSeries.locator('.picture-thumbs__caption')).toHaveText(/^Series · JPG/)
	await expect(alone.locator('.picture-thumbs__caption')).toHaveText(/^Rejected · JPG/)

	for (const [device, viewport] of SIZES) {
		await page.setViewportSize(viewport)
		for (const colorScheme of ['light', 'dark'] as const) {
			await page.emulateMedia({ colorScheme })
			const [series, plain] = [await withSeries.boundingBox(), await alone.boundingBox()]
			expect(series!.width).toBeCloseTo(plain!.width, 0)
			expect(series!.height).toBeCloseTo(plain!.height, 0)
			expect(await review.evaluate((dialog) => [dialog, ...dialog.querySelectorAll('*')].filter((element) => getComputedStyle(element).overflowX === 'auto' && element.scrollWidth > element.clientWidth).length)).toBe(0)
			await page.screenshot({ path: testInfo.outputPath(`review-${device}-${colorScheme}.png`), animations: 'disabled' })
		}
	}
})
