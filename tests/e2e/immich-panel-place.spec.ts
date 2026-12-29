// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, openFamilyNarrow, tile } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'

const MANY = 45809

withoutSampleFiles()

// A headless browser hides scrollbars, whose late arrival would move the grid too.
test.use({ storageState: { cookies: [], origins: [] }, launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

test.beforeEach(async ({ page }) => {
	await addUser(ALICE)
	await resetStub()
	await logIn(page, ALICE)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async ({ page }) => {
	await deleteUser(ALICE.username, page)
})

/** Opens the album with its counts held until its photos show; answers where the first photo is before and after them. `classified` is the number of screenshots and messenger images, `null` before the first classification. */
async function photoAroundCounts(page: Page, narrowNavigation: boolean, classified: number | null = null) {
	await (narrowNavigation ? openFamilyNarrow(page) : openFamily(page))
	const main = page.getByRole('main')
	let count = () => {}
	const counted = new Promise<void>((resolve) => {
		count = resolve
	})
	await page.route('**/api/v1/immich/family/counts', async (route) => {
		const response = await route.fetch()
		const counts = await response.json()
		await counted
		const devices = Array.from({ length: 12 }, (_, index) => ({ model: `Camera model ${index}`, count: MANY }))
		await route.fulfill({ response, json: { ...counts, devices, periods: counts.periods.map(() => MANY), kinds: { photo: MANY, live: MANY, video: MANY, screenshot: classified, messenger: classified } } })
	})

	if (narrowNavigation) {
		await page.locator('.app-navigation-toggle').click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('button', { name: /^Favourites 2026/ }).click()
	await expect(tile(page, 1)).toBeVisible()
	await expect(main).toContainText('Counting…')
	const before = await tile(page, 1).boundingBox()

	count()
	await expect(main.getByRole('button', { name: 'Camera model 11' })).toBeAttached()
	await expect(main.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'Messenger images' })).toContainText(classified === null ? 'Not available yet' : '45,809')
	return { before, after: await tile(page, 1).boundingBox() }
}

for (const width of [900, 1280, 1440, 1920]) {
	// spec: IMMICH-007.7
	test(`the photos of an opened album stay in their place when the counts arrive after them, at ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 })
		const { before, after } = await photoAroundCounts(page, width === 900)
		expect(before).not.toBeNull()
		expect(after).toEqual(before)
	})
}

// spec: IMMICH-006.7, IMMICH-007.7
test('all five kinds with their counts stay in the one line and move no photo', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 })
	const { before, after } = await photoAroundCounts(page, false, MANY)
	expect(before).not.toBeNull()
	expect(after).toEqual(before)
	const tops = await page.getByRole('main').getByRole('group', { name: 'Kind' }).getByRole('button').evaluateAll((chips) => chips.map((chip) => chip.getBoundingClientRect().top))
	expect(tops).toHaveLength(5)
	expect(new Set(tops).size).toBe(1)
})

test.describe('on a touch screen', () => {
	test.use({ hasTouch: true, viewport: { width: 1366, height: 1024 } })

	// spec: IMMICH-007.7
	test('the photos of an opened album stay in their place when the counts arrive after them', async ({ page }) => {
		const { before, after } = await photoAroundCounts(page, false)
		expect(before).not.toBeNull()
		expect(after).toEqual(before)
		expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
	})
})

test.describe('on a touch phone', () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

	test('the filter sheet keeps the year chips at their touch height', async ({ page }) => {
		await openFamilyNarrow(page)
		await page.getByRole('button', { name: /^Filters: / }).click()
		const sheet = page.getByRole('dialog', { name: 'Filters' })
		await expect(sheet).toBeInViewport()

		expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
		await expect(sheet.getByRole('group', { name: 'Year' }).getByRole('button').first()).toHaveCSS('height', '44px')
	})
})
