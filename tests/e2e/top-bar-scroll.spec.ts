// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

/** Pixel 7 in portrait. */
const PHONE = { width: 412, height: 915 }
/** Photos enough for the grid to scroll several screens on a phone. */
const PHOTOS = 45
/** A distance clear of the bar's height and of the 24 px travel. */
const FAR = 400
const FARTHER = 700
/** The bar's own height cannot be above this, so a position above it is the top. */
const TOP = 10
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_PHONE_SHOTS

test.use({ hasTouch: true, viewport: PHONE })

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** Saves a screenshot for the PR when `HONEYCOMB_PHONE_SHOTS` names a folder. */
async function shoot(page: Page, name: string): Promise<void> {
	if (SHOTS_DIR !== undefined) {
		await page.screenshot({ path: `${SHOTS_DIR}/${name}.png`, animations: 'disabled' })
	}
}

/** Scrolls the grid to a position and returns once the grid has seen the scroll event, as the end of a drag would. */
async function scrollTo(scroller: Locator, top: number): Promise<void> {
	await scroller.evaluate((element, y) => new Promise<void>((resolve) => {
		element.addEventListener('scroll', () => resolve(), { once: true })
		element.scrollTop = y
	}), top)
}

// spec: APP-006.1, APP-006.2, APP-006.4
test('hides the top bar on scrolling down, shows it on scrolling up and at the top', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Bar scroll ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (let photo = 1; photo <= PHOTOS; photo++) {
		await upload(page, `${folder}/IMG_${String(photo).padStart(4, '0')}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	const bar = page.locator('.grid-screen__bar')
	const scroller = page.locator('.photo-grid__scroller')
	const toolbar = page.locator('.grid-toolbar')
	await expect(toolbar).toBeVisible()
	const shownHeight = await bar.evaluate((element) => getComputedStyle(element).height)
	await shoot(page, 'top-bar-shown')

	await scrollTo(scroller, FAR)
	await expect(bar).toHaveClass(/grid-screen__bar--hidden/)
	await expect(bar).toHaveCSS('height', '0px')
	await expect(page.locator('.grid-screen__bar-clip')).toHaveAttribute('inert', '')
	await shoot(page, 'top-bar-hidden')

	await scrollTo(scroller, FARTHER)
	await expect(bar).toHaveClass(/grid-screen__bar--hidden/)

	await scrollTo(scroller, FARTHER - FAR / 2)
	await expect(bar).not.toHaveClass(/grid-screen__bar--hidden/)
	await expect(bar).toHaveCSS('height', shownHeight)

	await scrollTo(scroller, FARTHER - FAR / 2 + FAR / 4)
	await expect(bar).toHaveClass(/grid-screen__bar--hidden/)
	await scrollTo(scroller, TOP)
	await expect(bar).not.toHaveClass(/grid-screen__bar--hidden/)
})

// spec: APP-006.8
test('hides the top bar without a slide when the browser asks for reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Bar motion ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)

	for (const selector of ['.grid-screen__bar', '.grid-screen__bar-content']) {
		await expect(page.locator(selector)).toHaveCSS('transition-duration', '0s')
	}
})
