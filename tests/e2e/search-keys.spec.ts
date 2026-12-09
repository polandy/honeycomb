// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { appSettled } from './cull.ts'
import { openBrowse, ROOT, SEARCH_ENDPOINT, TABLETS, useSearchLibrary, WIDE } from './search.ts'

useSearchLibrary()

/** Answers the first search page with a quarter of the library and holds every later one. */
async function quarterThenHold(page: Page): Promise<void> {
	let answered = false
	await page.route(`**${SEARCH_ENDPOINT}?**`, async (route: Route) => {
		if (answered) {
			return
		}
		answered = true
		await route.fulfill({ json: { matches: [], scanned: 1, folder: `/${ROOT}/Iceland/Day 1`, nextCursor: 'c1', unreadable: [] } })
	})
}

const statusRegion = (page: Page) => page.locator('.hidden-visually[role="status"][aria-live="polite"]')

// Keys need a keyboard: the desktop and the tablets with one; a phone has no `/` (SEARCH-001.1).
for (const device of [...WIDE, ...TABLETS]) {
	test.describe(device.name, () => {
		const touch = !WIDE.includes(device)
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: touch, isMobile: touch })

		// spec: KEYS-001.14, KEYS-001.16, SEARCH-003.10, SEARCH-003.11, SEARCH-002.13
		test('searches by /, steps the results by Down and Up, and Esc stops, then closes back to the focused photo', async ({ page }, testInfo) => {
			await quarterThenHold(page)
			await openBrowse(page)
			const cells = page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')
			const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
			const rows = page.locator('.search-results__folder')
			const strip = page.locator('.search-strip')
			const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`search-keys-${name}-${device.name}.png`) })
			await expect(page.locator('.search-field__hint')).toHaveText('/')
			await cells.first().focus()
			await page.keyboard.press('ArrowRight')
			await expect(cells.nth(1)).toBeFocused()

			await page.keyboard.press('/')
			await expect(field).toBeFocused()
			await expect(field).toHaveValue('')
			await field.fill('day')
			await expect(strip).toHaveAttribute('data-state', 'running')
			await expect(statusRegion(page)).toHaveText(/^25 % searched · /)
			await expect(rows).toHaveCount(2)
			await shot('running')

			await page.keyboard.press('ArrowDown')
			await expect(rows.first()).toBeFocused()
			await page.keyboard.press('ArrowDown')
			await expect(rows.nth(1)).toBeFocused()
			await page.keyboard.press('ArrowUp')
			await page.keyboard.press('ArrowUp')
			await expect(field).toBeFocused()

			await page.keyboard.press('Escape')
			await expect(strip).toHaveAttribute('data-state', 'stopped')
			await expect(statusRegion(page)).toHaveText(/^Stopped · /)
			await expect(rows).toHaveCount(2)
			await shot('stopped')

			await page.keyboard.press('Escape')
			await expect(rows).toHaveCount(0)
			await expect(field).toHaveValue('')
			await expect(cells).toHaveCount(2)
			await expect(cells.nth(1)).toBeFocused()
			await shot('closed')
		})

		// spec: KEYS-001.14, SEARCH-002.13
		test('opens Browse with the search field focused by / on Folders', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await expect(page.getByRole('button', { name: 'More for Jura' })).toBeVisible()
			await appSettled(page)

			await page.keyboard.press('/')

			const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
			await expect(field).toBeFocused()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
			await field.fill('jura')
			await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'done')
			await expect(statusRegion(page)).toHaveText(/^Search finished · /)
			await page.screenshot({ path: testInfo.outputPath(`search-keys-folders-${device.name}.png`) })
		})
	})
}
