// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { appSettled } from './cull.ts'
import { openBrowse, SEARCH_ENDPOINT, useSearchLibrary } from './search.ts'

// A phone, a small tablet and a laptop, as the results' filters are checked on.
const DEVICES = [{ name: 'phone-390', width: 390, height: 844, touch: true }, { name: 'ipad-mini-portrait', width: 744, height: 1133, touch: true }, { name: 'laptop', width: 1280, height: 800, touch: false }]
const PHONE_MAX_WIDTH = 599
const DAY_1 = '#/browse/Library/Iceland/Day%201?v=1'
const DAY_2 = '#/browse/Library/Iceland/Day%202?v=1'
const IMG = '#/browse/search?v=1&q=img'
/** How far the test scrolls the results. */
const SCROLLED = 120

useSearchLibrary()

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search folders and photos' })
const grid = (page: Page) => page.getByRole('grid', { name: 'Photos' })
const cells = (page: Page) => grid(page).getByRole('gridcell')
const results = (page: Page) => page.getByRole('region', { name: 'Search results' })
const chip = (page: Page) => page.getByRole('button', { name: '← Results “img”' })

/** Shows the search field, which is behind the magnifier on a phone. */
async function openField(page: Page): Promise<void> {
	if (page.viewportSize()!.width <= PHONE_MAX_WIDTH) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
}

/** Expects the finished results of "img" under `hash`. */
async function expectResults(page: Page, hash: string, photos: number): Promise<void> {
	await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'done')
	await expect(results(page)).toBeVisible()
	await expect(cells(page)).toHaveCount(photos)
	await expect(field(page)).toHaveValue('img')
	await expect(page).toHaveURL((url) => url.hash === hash)
}

/** Expects the folder under `hash` in place of the results. */
async function expectFolder(page: Page, hash: string, photos: number): Promise<void> {
	await expect(results(page)).toBeHidden()
	await expect(cells(page)).toHaveCount(photos)
	await expect(page).toHaveURL((url) => url.hash === hash)
}

const entries = (page: Page) => page.evaluate(() => window.history.length)

for (const { name, width, height, touch } of DEVICES) {
	for (const scheme of ['light', 'dark'] as const) {
		test.describe(`${name} ${scheme}`, () => {
			test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch, colorScheme: scheme })

			// spec: BROWSE-006.2, BROWSE-006.5
			test('gives a typed search one entry, and Back shows the folder without it', async ({ page }) => {
				await openBrowse(page)
				await expect(page).toHaveURL((url) => url.hash === DAY_1)
				const before = await entries(page)
				await openField(page)
				for (const text of ['im', 'img']) {
					await field(page).fill(text)
					await expect(page).toHaveURL((url) => url.hash === `#/browse/search?v=1&q=${text}`)
				}
				await expectResults(page, IMG, 4)
				await page.getByRole('group', { name: 'Search in' }).getByRole('button', { name: /^This folder/ }).click()
				await expectResults(page, `${IMG}&in=Library/Iceland/Day%201`, 2)
				expect(await entries(page)).toBe(before + 1)

				await page.goBack()

				await expectFolder(page, DAY_1, 2)
				await expect(chip(page)).toBeHidden()
				await page.goForward()
				await expectResults(page, `${IMG}&in=Library/Iceland/Day%201`, 2)
			})

			// spec: BROWSE-006.6
			test('comes back from a result\'s folder to the results where they were left, by Back and by the chip', async ({ page }) => {
				let searches = 0
				page.on('request', (request) => (searches += request.url().includes(SEARCH_ENDPOINT) ? 1 : 0))
				await openBrowse(page)
				await openField(page)
				await field(page).fill('img')
				await expectResults(page, IMG, 4)
				const ran = searches
				const scrollTop = () => grid(page).evaluate((element) => element.scrollTop)
				await grid(page).evaluate((element, top) => element.scrollTo({ top }), SCROLLED)
				const left = await scrollTop()

				await cells(page).nth(2).click()
				const loupe = page.getByRole('dialog', { name: 'Loupe' })
				await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
				await loupe.getByRole('button', { name: 'Show in folder' }).click()
				await expectFolder(page, DAY_2, 1)
				await expect(chip(page)).toBeVisible()

				await page.goBack()
				await expectResults(page, IMG, 4)
				// The grid focuses the tile once it stands at its place.
				await expect(cells(page).nth(2)).toBeFocused()
				expect(await scrollTop()).toBe(left)

				await page.goForward()
				await expectFolder(page, DAY_2, 1)
				const before = await entries(page)
				await chip(page).click()
				await expectResults(page, IMG, 4)
				// The grid focuses the tile once it stands at its place.
				await expect(cells(page).nth(2)).toBeFocused()
				expect(await scrollTop()).toBe(left)
				expect(await entries(page)).toBe(before)
				expect(searches, 'the results are kept, not searched again').toBe(ran)
			})

			// spec: BROWSE-006.17
			test('opens a reloaded search in its folder', async ({ page }, testInfo) => {
				const hash = `${IMG}&in=Library/Iceland`
				// A goto that changes only the hash would stay in the open page.
				await page.goto('about:blank')
				await page.goto(`/index.php/apps/honeycomb/${hash}`)
				await appSettled(page)

				await expectResults(page, hash, 3)
				await expect(page.getByRole('group', { name: 'Search in' }).getByRole('button', { name: 'This folder: Iceland' })).toHaveAttribute('aria-pressed', 'true')
				expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width').toBeLessThanOrEqual(width)
				await page.screenshot({ path: testInfo.outputPath(`search-address-${name}-${scheme}.png`) })
			})
		})
	}
}
