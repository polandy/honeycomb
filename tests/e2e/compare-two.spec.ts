// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, viewStateSaved } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'

const PHONE = { width: 412, height: 915 }
// Apple's and Android's guidance for the smallest touch target.
const TOUCH_TARGET = 44

/** Culls a new folder of one series of three photos, a second apart. */
async function cullSeries(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Compare ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const second of [0, 1, 2]) {
		await upload(page, `${folder}/IMG_000${second + 1}.jpg`, withCaptureTime(JPEG, `2026:11:10 10:00:0${second}`))
	}
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(3)
}

/** Selects the second and first photo and opens Compare from the selection bar. */
async function compareSelection(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await page.getByRole('gridcell', { name: /^IMG_0002/ }).click()
	await page.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	await expect(page.getByText('2 selected')).toBeVisible()
	await page.getByRole('button', { name: 'Compare', exact: true }).click()
}

// spec: SERIES-010.13, SERIES-010.3, SERIES-010.4, SERIES-010.10
test('compares a selection of two with the earlier photo as A, blinks, zooms, picks and closes to the grid', async ({ page }) => {
	await cullSeries(page)
	await compareSelection(page)

	const compare = page.getByRole('dialog', { name: 'Compare 2 photos' })
	await compare.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu').getByText('From a selection of 2')).toBeVisible()
	await compare.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu')).toBeHidden()
	await expect(compare.locator('.compare-two__name')).toHaveText(['A · IMG_0001', 'B · IMG_0002'])
	await expect(compare.locator('.compare-two__zoom').first()).toHaveText(/^Fit · \d+ %$/)

	await compare.locator('.compare-two__pane').first().focus()

	// The 600 px fixture fits above 100 %, so Z steps to 200 %.
	await page.keyboard.press('z')
	await expect(compare.locator('.compare-two__zoom').first()).toHaveText('200 %')
	await expect(compare.locator('.compare-two__navigator')).toHaveCount(2)
	await page.keyboard.press('Space')
	await expect(compare.getByRole('button', { name: 'Blink' })).toHaveAttribute('aria-pressed', 'true')
	await page.keyboard.press('Escape')
	await expect(compare.getByRole('button', { name: 'Side by side' })).toHaveAttribute('aria-pressed', 'true')

	await compare.getByRole('button', { name: 'Pick A' }).click()
	await expect(compare.getByRole('button', { name: 'Pick A' })).toHaveAttribute('aria-pressed', 'true')
	await page.keyboard.press('Escape')

	await expect(compare).toBeHidden()
	await expect(page.getByRole('gridcell', { name: /^IMG_0001/ })).toHaveAccessibleName(/picked/i)
})

// spec: SERIES-010.13, SERIES-010.9, SERIES-010.15
test('opens from the series compare, swaps, lists its keys and returns to the series compare', async ({ page }) => {
	await cullSeries(page)
	await page.keyboard.press('n')
	const series = page.getByRole('dialog', { name: 'Compare series 1 of 1' })
	await series.getByRole('button', { name: 'Compare 2 photos' }).click()

	const compare = page.getByRole('dialog', { name: 'Compare 2 photos' })
	await compare.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu').getByText('From the series compare · series 1 of 1')).toBeVisible()
	await compare.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu')).toBeHidden()
	await page.keyboard.press('s')
	await expect(compare.locator('.compare-two__name')).toHaveText(['A · IMG_0002', 'B · IMG_0001'])
	await expect(compare.getByText('Swapped: IMG_0002 is A.')).toBeVisible()

	await page.keyboard.press('?')
	const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
	await expect(help.getByText('Space', { exact: true })).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(help).toBeHidden()
	await expect(compare).toBeVisible()

	await compare.getByRole('button', { name: 'Close' }).click()
	await expect(compare).toBeHidden()
	await expect(series).toBeVisible()
})

// spec: SERIES-010.13
test('opens from the loupe with its photo as A and lands the loupe on A', async ({ page }) => {
	await cullSeries(page)
	await page.getByRole('gridcell', { name: /^IMG_0002/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await loupe.getByRole('button', { name: 'More', exact: true }).click()
	await page.getByRole('menuitem', { name: 'Compare with IMG_0003' }).click()

	const compare = page.getByRole('dialog', { name: 'Compare 2 photos' })
	await compare.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu').getByText('From the loupe')).toBeVisible()
	await compare.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('menu')).toBeHidden()
	await expect(compare.locator('.compare-two__name')).toHaveText(['A · IMG_0002', 'B · IMG_0003'])
	await page.keyboard.press('Escape')

	await expect(compare).toBeHidden()
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
})

/** Opens Compare on a selection of the series' first two photos by touch. */
async function tapCompare(page: Page) {
	await cullSeries(page)
	await page.getByRole('button', { name: 'Select', exact: true }).tap()
	await page.getByRole('gridcell', { name: /^IMG_0002/ }).tap()
	await page.getByRole('gridcell', { name: /^IMG_0001/ }).tap()
	await page.getByRole('button', { name: 'Compare', exact: true }).tap()
	return page.getByRole('dialog', { name: 'Compare 2 photos' })
}

for (const viewport of [PHONE, { width: 390, height: 844 }]) {
	test.describe(`on a ${viewport.width} x ${viewport.height} phone`, () => {
		test.use({ hasTouch: true, isMobile: true, viewport })

		// spec: SERIES-010.23, SERIES-010.26, SERIES-010.27
		test('gives the photos 70 % of the height, in one toolbar row of controls of 44 px', async ({ page }, testInfo) => {
			const compare = await tapCompare(page)
			await expect(compare.locator('.compare-two__pane')).toHaveCount(2)

			const stage = (await compare.locator('.compare-two__stage').boundingBox())!
			expect(stage.height).toBeGreaterThanOrEqual(viewport.height * 0.7)
			expect(stage.x + stage.width).toBeLessThanOrEqual(viewport.width)
			const bar = compare.getByRole('toolbar')
			const rows = new Set<number>()
			for (const control of await bar.locator('button').all()) {
				const box = (await control.boundingBox())!
				rows.add(Math.round(box.y))
				expect(box.height).toBeGreaterThanOrEqual(TOUCH_TARGET)
			}
			expect(rows.size).toBe(1)
			for (const control of await compare.locator('.compare-two__decide button').all()) {
				expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(TOUCH_TARGET)
			}
			expect((await compare.getByRole('heading', { name: 'Compare 2 photos' }).boundingBox())!.height).toBeLessThanOrEqual(1)
			await testInfo.attach('compare-phone', { body: await page.screenshot(), contentType: 'image/png' })
		})
	})
}

test.describe('on a desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } })

	// spec: SERIES-010.23
	test('keeps the same one toolbar row, with the status over the stage', async ({ page }, testInfo) => {
		await cullSeries(page)
		await compareSelection(page)
		const compare = page.getByRole('dialog', { name: 'Compare 2 photos' })
		await expect(compare.locator('.compare-two__pane')).toHaveCount(2)
		// The stage is dark in the light theme too (design concept §3).
		await expect(compare.locator('.compare-two__pane').first()).toHaveCSS('background-color', 'rgb(26, 26, 26)')

		const rows = new Set<number>()
		for (const control of await compare.getByRole('toolbar').locator('button').all()) {
			rows.add(Math.round((await control.boundingBox())!.y))
		}
		expect(rows.size).toBe(1)
		await page.keyboard.press('s')
		const stage = (await compare.locator('.compare-two__stage').boundingBox())!
		const status = (await compare.locator('.compare-two__status').boundingBox())!
		expect(status.y + status.height).toBeLessThanOrEqual(stage.y + stage.height + 1)
		expect(status.y).toBeGreaterThanOrEqual(stage.y)
		await testInfo.attach('compare-desktop', { body: await page.screenshot(), contentType: 'image/png' })
	})
})

test.describe('on a touch phone', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: PHONE })

	// spec: SERIES-010.14
	test('stacks A on top of B, hides the info and keeps every button big enough to tap', async ({ page }) => {
		await cullSeries(page)
		await page.getByRole('button', { name: 'Select', exact: true }).tap()
		await page.getByRole('gridcell', { name: /^IMG_0002/ }).tap()
		await page.getByRole('gridcell', { name: /^IMG_0001/ }).tap()
		await page.getByRole('button', { name: 'Compare', exact: true }).tap()

		const compare = page.getByRole('dialog', { name: 'Compare 2 photos' })
		const panes = compare.locator('.compare-two__pane')
		await expect(panes).toHaveCount(2)
		const [top, bottom] = [await panes.nth(0).boundingBox(), await panes.nth(1).boundingBox()]
		expect(top!.y + top!.height).toBeLessThanOrEqual(bottom!.y + 1)
		await expect(compare.locator('.compare-two__info')).toBeHidden()
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width)
		for (const button of await compare.getByRole('button').all()) {
			if (await button.isVisible()) {
				expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(TOUCH_TARGET)
			}
		}
	})
})
