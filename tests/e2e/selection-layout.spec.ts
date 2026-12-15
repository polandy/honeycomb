// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 8
/** A pixel of rounding is no shift. */
const SHIFT_TOLERANCE_PX = 0.5
const TOUCH_TARGET_PX = 44
const MOUSE_TARGET_PX = 34
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_PHONE_SHOTS

interface Device { name: string, width: number, height: number, touch: boolean, minGridShare: number }

const DEVICES: Device[] = [
	{ name: 'ipad-pro-landscape-1366', width: 1366, height: 1024, touch: true, minGridShare: 0.7 },
	{ name: 'ipad-landscape-1180', width: 1180, height: 820, touch: true, minGridShare: 0.65 },
	{ name: 'ipad-portrait-820', width: 820, height: 1180, touch: true, minGridShare: 0.75 },
	{ name: 'phone-390', width: 390, height: 844, touch: true, minGridShare: 0.65 },
	{ name: 'desktop-1440', width: 1440, height: 900, touch: false, minGridShare: 0.7 },
]
/** The actions of the bar that reach the user inline or through More, by their accessible names. */
const REACHABLE = [/^Pick$/, /^Unflag$/, /^Reject$/, /^Rat/, /^Download$/, /^Tags$/, /^Move…$/, /^Delete…$/, /series/i, /^Compare$/, /^Remove RAWs…$/, /^Keep RAW/, /^(Colour label|No label)/]

/** Culls a new folder of one JPEG; returns the folder's name. */
async function culling(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Selection layout ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
}

/** The top edge of the grid. */
async function gridTop(page: Page): Promise<number> {
	return (await page.locator('.photo-grid').boundingBox())!.y
}

/** The accessible names of the bar's buttons that are shown. */
async function shownNames(bar: Locator): Promise<string[]> {
	return bar.evaluate((element) => [...element.querySelectorAll('button')]
		.filter((button) => button.getBoundingClientRect().width > 1 && button.closest('.selection-bar') === element)
		.map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''))
}

/** Saves a screenshot for the PR description when `HONEYCOMB_PHONE_SHOTS` names a folder. */
async function shoot(page: Page, name: string): Promise<void> {
	if (SHOTS_DIR !== undefined) {
		await page.screenshot({ path: `${SHOTS_DIR}/${name}.png`, animations: 'disabled' })
	}
}

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ hasTouch: device.touch, viewport: { width: device.width, height: device.height } })

		// spec: GRID-003.14, GRID-003.20, GRID-003.22
		test('keeps the grid in place and the bar to one row, every action reachable', async ({ page }) => {
			await culling(page)
			const before = await gridTop(page)
			await page.getByRole('button', { name: 'Select', exact: true }).click()
			const bar = page.locator('.selection-bar')
			await expect(bar).toBeVisible()
			expect(Math.abs(await gridTop(page) - before), 'grid top when the selection starts').toBeLessThanOrEqual(SHIFT_TOLERANCE_PX)

			await page.getByRole('gridcell').first().click()
			await expect(page.locator('.grid-selection-row').getByRole('button', { name: '1 selected' })).toBeVisible()
			expect(Math.abs(await gridTop(page) - before), 'grid top with a photo selected').toBeLessThanOrEqual(SHIFT_TOLERANCE_PX)

			const centres = await bar.evaluate((element) => [...element.children]
				.filter((child) => child.getBoundingClientRect().width > 1 && getComputedStyle(child).position !== 'absolute')
				.map((child) => child.getBoundingClientRect().top + child.getBoundingClientRect().height / 2))
			expect(Math.max(...centres) - Math.min(...centres), 'one action row').toBeLessThan(ROW_TOLERANCE_PX)
			expect(await bar.evaluate((element) => element.scrollWidth - element.clientWidth), 'bar overflow').toBeLessThanOrEqual(0)
			expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page overflow').toBeLessThanOrEqual(device.width)
			const target = device.touch ? TOUCH_TARGET_PX : MOUSE_TARGET_PX
			for (const button of await bar.locator('button:visible').all()) {
				expect((await button.boundingBox())!.height, 'target height').toBeGreaterThanOrEqual(target - 1)
			}

			for (const name of ['Pick', 'Reject', 'Delete…']) {
				await expect(bar.getByRole('button', { name, exact: true }), name).toBeVisible()
			}
			const inline = await shownNames(bar)
			const more = bar.getByRole('button', { name: 'More', exact: true })
			let reachable = inline
			if (await more.count() > 0) {
				await more.click()
				await page.getByRole('menuitem').first().waitFor()
				reachable = [...inline, ...await page.getByRole('menuitem').allTextContents()]
				await shoot(page, `selection-more-${device.name}`)
				await page.keyboard.press('Escape')
			}
			for (const action of REACHABLE) {
				expect(reachable.some((name) => action.test(name.trim())), String(action)).toBe(true)
			}

			const share = (await page.locator('.photo-grid').boundingBox())!.height / device.height
			expect(share, 'grid share of the page').toBeGreaterThanOrEqual(device.minGridShare)
			await shoot(page, `selection-${device.name}`)

			await page.getByRole('button', { name: 'Done', exact: true }).click()
			await expect(bar).toBeHidden()
			expect(Math.abs(await gridTop(page) - before), 'grid top when the selection ends').toBeLessThanOrEqual(SHIFT_TOLERANCE_PX)
		})
	})
}
