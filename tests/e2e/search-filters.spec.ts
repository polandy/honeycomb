// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { openBrowse, useSearchLibrary } from './search.ts'

// A phone, a small tablet and a laptop: the chips and the bar take the least and the most room here.
const DEVICES = [{ name: 'phone-390', width: 390, height: 844, touch: true }, { name: 'ipad-mini-portrait', width: 744, height: 1133, touch: true }, { name: 'laptop', width: 1280, height: 800, touch: false }]
const PHONE_MAX_WIDTH = 599

useSearchLibrary()

const cells = (page: Page) => page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')

/** Searches for "img", which finds the library's four photos, the field behind the magnifier on a phone. */
async function searchImg(page: Page): Promise<void> {
	if (page.viewportSize()!.width <= PHONE_MAX_WIDTH) {
		await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
	}
	const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
	await field.fill('img')
	await field.press('Enter')
	await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'done')
	await expect(cells(page)).toHaveCount(4)
}

const chip = (page: Page, name: RegExp) => page.locator('.grid-toolbar').getByRole('group', { name: 'Flag' }).getByRole('button', { name })
const countLine = (page: Page) => page.locator('.grid-toolbar__count')

/** Expects the page to be no wider than its viewport. */
async function expectNoOverflow(page: Page): Promise<void> {
	expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width').toBeLessThanOrEqual(page.viewportSize()!.width)
}

for (const { name, width, height, touch } of DEVICES) {
	for (const scheme of ['light', 'dark'] as const) {
		test.describe(`${name} ${scheme}`, () => {
			test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch, colorScheme: scheme })

			// spec: SEARCH-003.5, SEARCH-003.15, SEARCH-003.18
			test('narrows the photo results by the flag chips and offers every found photo when none passes', async ({ page }, testInfo) => {
				const shot = (step: string) => page.screenshot({ path: testInfo.outputPath(`search-filters-${step}-${name}-${scheme}.png`) })
				await openBrowse(page)
				await searchImg(page)
				await expect(countLine(page)).toHaveText('4 found photos')
				const chips = await chip(page, /^Rejected/).boundingBox()

				await chip(page, /^Rejected 0$/).click()
				await expect(page.getByText('No found photo passes the filter.')).toBeVisible()
				await expect(cells(page)).toHaveCount(0)
				await expect(countLine(page)).toHaveText('0 of 4 found photos shown')
				expect(await chip(page, /^Rejected/).boundingBox(), 'the chip stays where it was pressed').toEqual(chips)
				await expectNoOverflow(page)
				await shot('none')
				await page.getByRole('button', { name: 'Show all found photos' }).click()
				await expect(cells(page)).toHaveCount(4)
				await expect(chip(page, /^Rejected 0$/)).toHaveAttribute('aria-pressed', 'false')

				await cells(page).nth(2).focus()
				await page.keyboard.press('x')
				await expect(chip(page, /^Rejected 1$/)).toBeVisible()
				await chip(page, /^Rejected 1$/).click()

				await expect(cells(page)).toHaveCount(1)
				await expect(cells(page).first()).toHaveClass(/photo-tile--rejected/)
				await expect(page.getByRole('heading', { name: 'Folders (0)' })).toBeVisible()
				await expect(page.getByRole('heading', { name: 'Photos (1)' })).toBeVisible()
				await expect(countLine(page)).toHaveText('1 of 4 found photos shown')
				await expectNoOverflow(page)
				await shot('rejected')
			})

			// spec: SEARCH-003.19
			test('narrows them by the filter bar, pages only those in the loupe and closes the bar by Esc before the search', async ({ page }, testInfo) => {
				const bar = page.locator('.filter-bar')
				await openBrowse(page)
				await searchImg(page)
				for (const at of [1, 3]) {
					await cells(page).nth(at).focus()
					await page.keyboard.press('3')
				}

				await page.keyboard.press('\\')
				await expect(bar).toBeVisible()
				await bar.getByRole('button', { name: /3 stars/ }).click()
				await expect(bar.locator('.filter-bar__count')).toHaveText('2 of 4')
				await expect(countLine(page)).toHaveText('2 of 4 found photos shown')
				await expectNoOverflow(page)
				await page.screenshot({ path: testInfo.outputPath(`search-filters-bar-${name}-${scheme}.png`) })

				await cells(page).first().focus()
				await page.keyboard.press('Escape')
				await expect(bar).toBeHidden()
				await expect(cells(page)).toHaveCount(2)
				await cells(page).first().click()
				const loupe = page.getByRole('dialog', { name: 'Loupe' })
				const position = loupe.locator('.loupe-title-row__count')
				await expect(position).toHaveText('1 / 2 results')
				const guide = loupe.getByRole('dialog', { name: 'How to cull' })
				await guide.getByRole('button', { name: 'Got it' }).click()
				await expect(guide).toBeHidden()

				// One star less filters the shown photo out; it stays until the user goes on.
				await page.keyboard.press('2')
				await expect(countLine(page)).toHaveText('1 of 4 found photos shown')
				await expect(position).toHaveText('1 / 2 results')
				await page.keyboard.press('ArrowRight')
				await expect(position).toHaveText('1 / 1 results')
			})
		})
	}
}
