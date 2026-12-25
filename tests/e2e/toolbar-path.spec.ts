// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { E2E_SETTINGS, positionSaved, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload } from './files.ts'

const PHONE = { width: 390, height: 844 }
const DESKTOP_WIDE = { width: 1440, height: 900 }
const FOLDER = '2025-06-14 Bretagne'
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12
/** The smallest width a finger can use (GRID-001.30). */
const TOUCH_TARGET_PX = 44

/** Culls a dated folder of a new library root from *Folders*, so the toolbar offers Mark done; returns the root's name. */
async function cullDatedFolder(page: Page): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const root = `Photos ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await createFolder(page, `${root}/${FOLDER}`)
	await upload(page, `${root}/${FOLDER}/IMG_0001.jpg`, JPEG)
	await upload(page, `${root}/${FOLDER}/IMG_0001.NEF`, RAW)
	await upload(page, `${root}/${FOLDER}/IMG_0002.jpg`, JPEG)
	await putSettings(page, { libraryRoots: [`/${root}`] })
	await page.reload()
	await page.locator('.folders-screen').getByRole('button', { name: `Cull ${FOLDER}` }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
	await expect(page.locator('[data-mark-done]')).toBeAttached()
	return root
}

/** How many rows the toolbar's visible controls take. */
async function toolbarRows(page: Page): Promise<number> {
	return page.locator('.grid-toolbar').evaluate((toolbar, tolerance) => {
		const centres = [...toolbar.querySelectorAll('button, .cull-progress__count, .progress-bar')]
			.map((element) => element.getBoundingClientRect())
			.filter((box) => box.width > 0 && box.height > 0)
			.map((box) => box.top + box.height / 2)
			.sort((a, b) => a - b)
		return centres.filter((centre, i) => i === 0 || centre - centres[i - 1]! > tolerance).length
	}, ROW_TOLERANCE_PX)
}

/** Whether the element shows its whole text, without an ellipsis. */
async function shownWhole(page: Page, selector: string): Promise<boolean> {
	return page.locator(selector).evaluate((element) => element.clientWidth > 0 && element.scrollWidth <= element.clientWidth)
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: GRID-001.17, GRID-001.34
test('shows the whole folder name and its parent folder on a 1440 px desktop with the navigation open, in two rows', async ({ page }, testInfo) => {
	await page.setViewportSize(DESKTOP_WIDE)
	const root = await cullDatedFolder(page)

	await expect(page.locator('.grid-toolbar__leaf')).toHaveText(FOLDER)
	await expect(page.locator('.grid-toolbar__segment')).toHaveText([root])
	expect(await shownWhole(page, '.grid-toolbar__leaf')).toBe(true)
	expect(await toolbarRows(page)).toBe(2)
	await page.screenshot({ path: testInfo.outputPath('toolbar-path-1440.png'), animations: 'disabled' })
})

test.describe('on a touch phone', () => {
	test.use({ hasTouch: true, isMobile: true })

	// spec: GRID-001.30
	test('takes at most two rows with Filters, Select and More in view, Mark done in the More menu', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE)
		await cullDatedFolder(page)

		expect(await toolbarRows(page)).toBeLessThanOrEqual(2)
		for (const name of ['Filters', 'Select', 'More']) {
			await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
		}
		// spec: BROWSE-001.13
		await expect(page.locator('[data-mark-done]')).toBeHidden()
		await page.getByRole('button', { name: 'More', exact: true }).click()
		await expect(page.locator('[data-menu-mark-done]')).toBeVisible()
		await page.screenshot({ path: testInfo.outputPath('toolbar-phone-390.png'), animations: 'disabled' })
	})

	for (const width of [360, 390]) {
		// spec: GRID-001.30
		test(`keeps the folder button and More usable at ${width} px while Resume is offered`, async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: PHONE.height })
			await cullDatedFolder(page)
			const stored = positionSaved(page)
			await page.getByRole('gridcell', { name: /^IMG_0002/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await stored
			await page.keyboard.press('Escape')
			await expect(loupe).toBeHidden()
			await page.reload()

			for (const name of ['Continue where you left off', /^Folders, current:/, 'Select', 'More']) {
				const control = page.getByRole('button', { name, exact: true })
				await expect(control).toBeInViewport({ ratio: 1 })
				expect((await control.boundingBox())!.width, `width of ${name}`).toBeGreaterThanOrEqual(TOUCH_TARGET_PX)
			}
			await expect(page.locator('.grid-toolbar__mode')).toBeVisible({ visible: width >= 390 })
			expect(await toolbarRows(page)).toBeLessThanOrEqual(2)
			expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
			await page.screenshot({ path: testInfo.outputPath(`toolbar-phone-resume-${width}.png`), animations: 'disabled' })
		})
	}
})
