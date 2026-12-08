// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

/** A library root without photos of its own: a trip of two days, and a folder beside it. */
const PHOTOS: Record<string, number> = { 'Iceland/Day 1': 2, 'Iceland/Day 2': 1, Jura: 1 }
const ROOT = 'Library'
// The reference devices (docs/dev/plan.md Reference devices): the tree beside the grid, as a drawer, and on a phone.
const WIDE = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'ipad-mini-landscape', width: 1133, height: 744 }]
const TABLETS = [{ name: 'ipad-mini-portrait', width: 744, height: 1133 }, { name: 'ipad-pro-11-portrait', width: 834, height: 1210 }]
const PHONES = [{ name: 'pixel-9-pro', width: 427, height: 952 }, { name: 'phone-390', width: 390, height: 844 }]
const SEARCH_ENDPOINT = '/apps/honeycomb/api/v1/search'
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `search-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, `${ROOT}/Iceland`, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	for (const [folder, photos] of Object.entries(PHOTOS)) {
		for (let photo = 1; photo <= photos; photo++) {
			await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, JPEG, user.username)
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

// SQLite refuses the deletion while a request of the page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Opens *Browse* from the navigation on the first folder *Day 1*, closing the navigation where it covers the page. */
async function openBrowse(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: 'More for Jura' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
	if ((page.viewportSize()?.width ?? 0) < 1024 && await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
	}
}

/** Counts the requests to the search endpoint from now on. */
function searchRequests(page: Page): () => number {
	let count = 0
	page.on('request', (request) => {
		if (request.url().includes(SEARCH_ENDPOINT)) {
			count++
		}
	})
	return () => count
}

/** How many rows the toolbar's visible controls fill. */
async function toolbarRows(toolbar: Locator): Promise<number> {
	return toolbar.evaluate((element, tolerance) => {
		const centres = [...element.querySelectorAll('button, input, .cull-progress__count, .grid-toolbar__count')]
			.map((each) => each.getBoundingClientRect())
			.filter((box) => box.width > 0 && box.height > 0)
			.map((box) => box.top + box.height / 2)
			.sort((a, b) => a - b)
		return centres.filter((centre, i) => i === 0 || centre - centres[i - 1]! > tolerance).length
	}, ROW_TOLERANCE_PX)
}

/** Neither the page, the first toolbar row the field stands in, nor the search strip scrolls sideways. */
async function expectNoOverflow(page: Page, width: number): Promise<void> {
	expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page').toBeLessThanOrEqual(width)
	for (const part of await page.locator('.grid-toolbar__row--folder, .search-strip').all()) {
		expect(await part.evaluate((element) => element.scrollWidth - element.clientWidth), await part.getAttribute('class') ?? '').toBeLessThanOrEqual(0)
	}
}

for (const device of WIDE) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: SEARCH-001.1, SEARCH-001.3, SEARCH-001.6, SEARCH-001.7, SEARCH-003.3
		test('finds folders by name in the browser, the results in the grid\'s place beside the tree', async ({ page }, testInfo) => {
			await openBrowse(page)
			const requests = searchRequests(page)
			const firstRow = page.locator('.grid-toolbar__row--folder')
			const field = firstRow.getByRole('searchbox', { name: 'Search folders and photos' })
			const results = page.getByRole('region', { name: 'Search results' })
			await expect(field).toBeVisible()
			await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeHidden()

			await field.fill('d')
			await expect(page.getByText('Type at least 2 characters')).toBeVisible()
			await expect(results).toBeHidden()
			await expect(page.getByRole('grid', { name: 'Photos' })).toBeVisible()

			await field.fill('day')
			await expect(results.getByRole('heading', { name: 'Folders (2)' })).toBeVisible()
			await expect(results.getByRole('button', { name: /^Open Day/ })).toHaveText([/Day 1.*in \/Library\/Iceland.*2 photos.*Open/, /Day 2.*in \/Library\/Iceland.*1 photo.*Open/])
			await expect(page.getByRole('group', { name: 'Search in' }).getByRole('button', { name: 'Library' })).toHaveAttribute('aria-pressed', 'true')
			await expect(page.getByRole('grid', { name: 'Photos' })).toBeHidden()
			await expect(page.getByRole('tree', { name: 'Folders' })).toBeVisible()
			await expectNoOverflow(page, device.width)
			await page.screenshot({ path: testInfo.outputPath(`search-results-${device.name}.png`) })
			expect(requests(), 'search endpoint requests').toBe(0)
		})

		// spec: SEARCH-001.4
		test('keeps to the selected folder with This folder, and a found folder opens in Browse', async ({ page }) => {
			await openBrowse(page)
			const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
			const results = page.getByRole('region', { name: 'Search results' })
			await page.getByRole('tree', { name: 'Folders' }).getByRole('treeitem', { name: /^Iceland/ }).click()

			await field.fill('ju')
			await expect(results.getByRole('heading', { name: 'Folders (1)' })).toBeVisible()
			await page.getByRole('group', { name: 'Search in' }).getByRole('button', { name: 'This folder: Iceland' }).click()
			await expect(results.getByRole('heading', { name: 'Folders (0)' })).toBeVisible()

			await page.getByRole('group', { name: 'Search in' }).getByRole('button', { name: 'Library' }).click()
			await results.getByRole('button', { name: 'Open Jura in /Library' }).click()
			await expect(results).toBeHidden()
			await expect(field).toHaveValue('')
			await expect(page.getByRole('tree', { name: 'Folders' }).getByRole('treeitem', { selected: true })).toHaveText(/^Jura/)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
		})

		test('closes the search by Clear search and shows the folder again', async ({ page }) => {
			await openBrowse(page)
			const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
			await field.fill('day')
			await expect(page.getByRole('region', { name: 'Search results' })).toBeVisible()

			await page.getByRole('button', { name: 'Clear search' }).click()

			await expect(page.getByRole('region', { name: 'Search results' })).toBeHidden()
			await expect(field).toHaveValue('')
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
		})
	})
}

for (const device of TABLETS) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: true, isMobile: true })

		// spec: SEARCH-001.1
		test('shows the field in the first toolbar row beside the folder button', async ({ page }, testInfo) => {
			await openBrowse(page)
			const firstRow = page.locator('.grid-toolbar__row--folder')

			await expect(firstRow.getByRole('searchbox', { name: 'Search folders and photos' })).toBeInViewport({ ratio: 1 })
			await expect(firstRow.getByRole('button', { name: 'Folders, current: Day 1' })).toBeVisible()
			await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeHidden()
			await expectNoOverflow(page, device.width)
			await page.screenshot({ path: testInfo.outputPath(`search-field-${device.name}.png`) })

			await firstRow.getByRole('searchbox', { name: 'Search folders and photos' }).fill('ice')
			await expect(page.getByRole('region', { name: 'Search results' }).getByRole('heading', { name: 'Folders (1)' })).toBeVisible()
			await expectNoOverflow(page, device.width)
			await page.screenshot({ path: testInfo.outputPath(`search-results-${device.name}.png`) })
		})
	})
}

for (const device of PHONES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: true, isMobile: true })

		// spec: SEARCH-001.2
		test('turns the first toolbar row into the field by the magnifier, two rows at most', async ({ page }, testInfo) => {
			await openBrowse(page)
			const toolbar = page.locator('.grid-toolbar')
			const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
			await expect(field).toBeHidden()

			await toolbar.getByRole('button', { name: 'Search', exact: true }).click()

			await expect(field).toBeFocused()
			await expect(field).toBeInViewport({ ratio: 1 })
			for (const name of ['Folders, current: Day 1', 'Select', 'More', 'Search']) {
				await expect(toolbar.getByRole('button', { name, exact: true })).toBeHidden()
			}
			expect(await toolbarRows(toolbar), 'toolbar rows').toBeLessThanOrEqual(2)
			await expectNoOverflow(page, device.width)

			await field.fill('day')
			await field.press('Enter')
			await expect(page.getByRole('region', { name: 'Search results' }).getByRole('heading', { name: 'Folders (2)' })).toBeVisible()
			expect(await toolbarRows(toolbar), 'toolbar rows').toBeLessThanOrEqual(2)
			await expectNoOverflow(page, device.width)
			await page.screenshot({ path: testInfo.outputPath(`search-phone-${device.name}.png`) })

			await page.getByRole('button', { name: 'Clear search' }).click()
			await expect(field).toBeHidden()
			await expect(toolbar.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
		})
	})
}
