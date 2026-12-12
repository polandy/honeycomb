// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, STUB_TODAY, tile } from './immich-grid.ts'
import { leavePage, logIn, occ } from './server.ts'

const PHONE = { width: 390, height: 844 }
const TABLET = { width: 768, height: 1024 }
const DESKTOP = { width: 1280, height: 800 }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The toolbar's *Filters* button. */
function filtersButton(page: Page): Locator {
	return page.locator('.grid-toolbar').getByRole('button', { name: /^Filters/ })
}

/** The rounded boxes of the given controls, to prove that none moved. */
async function boxes(locator: Locator): Promise<string[]> {
	return locator.evaluateAll((elements) => elements.map((element) => {
		const box = element.getBoundingClientRect()
		return `${Math.round(box.left)},${Math.round(box.top)},${Math.round(box.width)}`
	}))
}

/** The label of the grid's first photo, the top left one whose lower half is in view, and its top on the screen. */
async function firstPhoto(page: Page): Promise<{ name: string, top: number }> {
	return page.evaluate(() => {
		const scroller = document.querySelector('.photo-grid__scroller')!.getBoundingClientRect()
		const tiles = [...document.querySelectorAll('[role="gridcell"]')]
			.map((tile) => ({ name: tile.getAttribute('aria-label') ?? '', box: tile.getBoundingClientRect() }))
			.filter(({ box }) => box.top + box.height / 2 >= scroller.top)
			.sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
		return { name: tiles[0]!.name.split(',')[0]!, top: Math.round(tiles[0]!.box.top) }
	})
}

/** Opens the Immich source below 1024 px, where the navigation is a drawer, and closes the drawer again. */
async function openFamilyNarrow(page: Page) {
	await page.clock.setFixedTime(STUB_TODAY)
	await page.goto('/index.php/apps/honeycomb/')
	const toggle = page.locator('.app-navigation-toggle')
	await toggle.click()
	const immich = page.getByRole('button', { name: 'Immich', exact: true })
	await immich.click()
	await expect(immich).toHaveAttribute('aria-pressed', 'true')
	await toggle.click()
	await expect(immich).toBeHidden()
	await expect(page.getByRole('main')).toContainText('3,660 of 3,660')
	await expect(tile(page, 1)).toBeVisible()
}

/** Scrolls the grid as the user would, with the wheel over its middle, or its upper part clear of an open sheet. */
async function wheel(page: Page, deltaY: number, over: 'middle' | 'top' = 'middle') {
	const box = (await page.locator('.photo-grid__scroller').boundingBox())!
	await page.mouse.move(box.x + box.width / 2, over === 'top' ? box.y + 100 : box.y + box.height / 2)
	await page.mouse.wheel(0, deltaY)
}

test.describe('Immich filters', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeEach(async ({ page }) => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(async ({ page }) => {
		await leavePage(page)
		occ(['user:delete', ALICE.username])
	})

	test.describe('at 1280 px', () => {
		test.use({ viewport: DESKTOP })

		// spec: IMMICH-007.1, IMMICH-007.2, IMMICH-002.30, IMMICH-002.31
		test('orders the groups, jumps by year and month without moving a chip, and keeps Clear filters in place', async ({ page }) => {
			await openFamily(page)
			const panel = page.locator('.filter-bar')
			await expect(panel.locator('.filter-bar__group')).toHaveText([/^Time/, /^Rating/, /^Kind/, /^Device/])
			const years = panel.getByRole('group', { name: 'Year' }).getByRole('button')
			await expect(years).toHaveText(['Last 7 days 3,660', '2026 3,660', 'All phone uploads 3,660'])
			const months = panel.getByRole('group', { name: 'Month of 2026' }).getByRole('button')
			await expect(months).toHaveCount(13)
			await expect(months.filter({ hasText: /^Nov/ })).toHaveAttribute('aria-pressed', 'true')
			await expect(months.filter({ hasText: /^Oct/ })).toBeDisabled()
			const clear = panel.getByRole('button', { name: 'Clear filters' })
			await expect(clear).toBeDisabled()
			await page.screenshot({ path: test.info().outputPath('immich-filters-1280.png') })

			await years.filter({ hasText: /^All phone uploads/ }).click()
			const noYear = panel.getByRole('group', { name: 'Month' }).getByRole('button')
			await expect(noYear).toHaveText(['Pick a year', ...MONTHS])
			for (const button of await noYear.all()) {
				await expect(button).toBeDisabled()
			}
			await expect(clear).toBeEnabled()
			await expect(years).toHaveText(['Last 7 days 3,660', '2026 3,660', 'All phone uploads 3,660'])
			const before = await boxes(panel.locator('.filter-bar__chip, .filter-bar__end button'))

			await years.filter({ hasText: /^2026/ }).click()
			await expect(months.first()).toHaveText('All of 2026 3,660')
			await expect(months.first()).toHaveAttribute('aria-pressed', 'true')
			expect(await boxes(panel.locator('.filter-bar__chip, .filter-bar__end button'))).toEqual(before)
			await months.filter({ hasText: /^Nov/ }).click()
			await expect(months.filter({ hasText: /^Nov/ })).toHaveAttribute('aria-pressed', 'true')
			await expect(months.filter({ hasText: /^Nov/ })).toHaveText('Nov 3,660')
			await expect(clear).toBeDisabled()
			expect(await boxes(panel.locator('.filter-bar__chip, .filter-bar__end button'))).toEqual(before)
		})

		// spec: IMMICH-007.4
		test('opens and closes the panel in place: the height animates, the toolbar stays and the grid keeps its first photo', async ({ page }) => {
			await page.emulateMedia({ reducedMotion: 'no-preference' })
			await openFamily(page)
			const filters = filtersButton(page)
			const disclosure = page.locator('.disclosure')
			await expect(filters).toHaveAttribute('aria-expanded', 'true')
			await expect(disclosure).toHaveCSS('transition-duration', '0.22s')
			await wheel(page, 500)
			await expect(tile(page, 1)).not.toBeInViewport()
			const photo = (await firstPhoto(page)).name
			const toolbar = await boxes(page.locator('.grid-toolbar button:visible'))
			const openRows = await disclosure.evaluate((element) => getComputedStyle(element).gridTemplateRows)

			await filters.click()
			await expect(filters).toHaveAttribute('aria-expanded', 'false')
			await expect(disclosure).toHaveCSS('transition-duration', '0.18s')
			await expect(disclosure).toHaveCSS('grid-template-rows', '0px')
			expect(await boxes(page.locator('.grid-toolbar button:visible'))).toEqual(toolbar)
			expect((await firstPhoto(page)).name).toBe(photo)
			await expect(disclosure.locator('.disclosure__inner')).toHaveAttribute('inert', '')

			await filters.click()
			await expect(disclosure).toHaveCSS('grid-template-rows', openRows)
			expect(await boxes(page.locator('.grid-toolbar button:visible'))).toEqual(toolbar)
			expect((await firstPhoto(page)).name).toBe(photo)
		})

		// spec: IMMICH-007.4
		test('shows and hides the panel at once under reduced motion, the configured default', async ({ page }) => {
			await openFamily(page)
			await expect(page.locator('.disclosure')).toHaveCSS('transition-duration', '0s')
			await expect(page.locator('.disclosure .filter-bar')).toHaveCSS('transition-duration', '0s')
		})
	})

	for (const [name, viewport] of [['390', PHONE], ['768', TABLET]] as const) {
		test.describe(`at ${name} px`, () => {
			test.use({ viewport })

			// spec: IMMICH-007.5
			test('starts with the sheet closed and the summary row, and closes the sheet with Done, Esc, a swipe and a scroll', async ({ page }) => {
				await openFamilyNarrow(page)
				const sheet = page.getByRole('dialog', { name: 'Filters' })
				const summary = page.getByRole('button', { name: 'Filters: Nov 2026' })
				const filters = filtersButton(page)
				await expect(sheet).toBeHidden()
				await expect(filters).toHaveAttribute('aria-expanded', 'false')
				await expect(filters).toBeInViewport()
				await expect(summary).toBeInViewport()
				await expect(page.locator('.immich-summary__count')).toHaveText('3,660 photos')
				await expect(page.locator('.immich-summary')).toHaveCSS('height', '44px')
				await page.screenshot({ path: test.info().outputPath(`immich-filters-${name}-closed.png`) })

				await summary.click()
				await expect(sheet).toBeVisible()
				await expect(filters).toHaveAttribute('aria-expanded', 'true')
				await expect(sheet).toHaveCSS('transform', 'none')
				expect(Math.round((await sheet.boundingBox())!.y + (await sheet.boundingBox())!.height)).toBe(viewport.height)
				expect((await sheet.boundingBox())!.height).toBeLessThanOrEqual(Math.ceil(viewport.height * 0.55))
				await page.screenshot({ path: test.info().outputPath(`immich-filters-${name}-open.png`) })
				await sheet.getByRole('button', { name: 'Done' }).click()
				await expect(sheet).toBeHidden()
				await expect(filters).toBeFocused()

				await filters.click()
				await expect(sheet).toBeVisible()
				await sheet.getByRole('group', { name: 'Kind' }).getByRole('button').first().focus()
				await page.keyboard.press('Escape')
				await expect(sheet).toBeHidden()
				await expect(filters).toBeFocused()

				await filters.click()
				await expect(sheet).toHaveCSS('transform', 'none')
				const handle = (await sheet.locator('.filter-sheet__handle').boundingBox())!
				await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
				await page.mouse.down()
				await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 80)
				await page.mouse.up()
				await expect(sheet).toBeHidden()

				await filters.click()
				await expect(sheet).toBeVisible()
				await wheel(page, 120, 'top')
				await expect(sheet).toBeHidden()
			})

			// spec: IMMICH-007.6
			test('slides the summary row away on scrolling down and back on scrolling up, moving no photo', async ({ page }) => {
				await openFamilyNarrow(page)
				const row = page.locator('.immich-summary')
				const scroller = page.locator('.photo-grid__scroller')
				const gridBox = await scroller.boundingBox()
				await expect(row).toHaveCSS('transform', 'none')
				await wheel(page, 300)
				await expect(tile(page, 1)).not.toBeInViewport()
				await expect(row).toHaveClass(/immich-summary--away/)
				await expect(row).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -44)')
				expect(await scroller.boundingBox()).toEqual(gridBox)

				await wheel(page, -60)
				await expect(row).not.toHaveClass(/immich-summary--away/)
				await expect(row).toHaveCSS('transform', 'none')
				expect(await scroller.boundingBox()).toEqual(gridBox)
			})

			// spec: IMMICH-007.1, IMMICH-007.2
			test('jumps to a year and a month in the sheet without moving a chip, the summary row naming the time', async ({ page }) => {
				await openFamilyNarrow(page)
				await filtersButton(page).click()
				const sheet = page.getByRole('dialog', { name: 'Filters' })
				const years = sheet.getByRole('group', { name: 'Year' }).getByRole('button')
				await years.filter({ hasText: /^All phone uploads/ }).click()
				await expect(sheet.getByRole('group', { name: 'Month' }).getByRole('button').first()).toHaveText('Pick a year')
				await expect(page.getByRole('button', { name: 'Filters: All phone uploads' })).toBeVisible()
				await expect(years).toHaveText(['Last 7 days 3,660', '2026 3,660', 'All phone uploads 3,660'])
				const before = await boxes(sheet.locator('.filter-bar__chip, .filter-bar__end button'))

				await years.filter({ hasText: /^2026/ }).click()
				const months = sheet.getByRole('group', { name: 'Month of 2026' }).getByRole('button')
				await expect(months.first()).toHaveAttribute('aria-pressed', 'true')
				await months.filter({ hasText: /^Nov/ }).click()
				await expect(months.filter({ hasText: /^Nov/ })).toHaveAttribute('aria-pressed', 'true')
				await expect(months.filter({ hasText: /^Nov/ })).toHaveText('Nov 3,660')
				expect(await boxes(sheet.locator('.filter-bar__chip, .filter-bar__end button'))).toEqual(before)
				await expect(sheet).toBeVisible()
				await expect(page.getByRole('button', { name: 'Filters: Nov 2026' })).toBeVisible()
			})
		})
	}
})
