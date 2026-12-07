// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'

const ROOT = '/Photos'
const GB = 1024 ** 3
const VIEWPORTS = [
	{ name: 'a desktop', width: 1280, height: 900, header: true },
	{ name: 'a phone', width: 390, height: 844, header: false },
]

let nextId = 9300

/** An open row of the stubbed list. */
function folder(name: string, fields: object) {
	return { fileId: ++nextId, root: ROOT, path: `${ROOT}/${name}`, photos: 10, bytes: GB, rawBytes: 0, picked: 2, rejected: 0, undecided: 8, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null, ...fields }
}

const FOLDERS = [
	folder('Alps', { bytes: 2 * GB }),
	folder('Beach', { bytes: 8 * GB, picked: 6, undecided: 4 }),
	folder('Coast', { bytes: 4 * GB }),
]

/** Opens the Library on Suggested with the stubbed folders. */
async function openSuggested(page: Page): Promise<Locator> {
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	// The settings write needs the page's request token; the reload reads the roots.
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const screen = page.locator('.folders-screen')
	await screen.getByRole('button', { name: /^Suggested/ }).click()
	await expect(screen.getByRole('article', { name: 'Alps' })).toBeVisible()
	return screen
}

/** The rows' names from top to bottom. */
function order(screen: Locator): Promise<string[]> {
	return screen.locator('.folder-row__name').allTextContents()
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const viewport of VIEWPORTS) {
	// spec: FOLDERS-007.31
	test(`sorts by size and direction with a size column on ${viewport.name}`, async ({ page }) => {
		await page.setViewportSize({ width: viewport.width, height: viewport.height })
		const screen = await openSuggested(page)

		await expect(screen.locator('.page-title-row')).toContainText('3 folders · 14 GB')
		await screen.getByRole('combobox', { name: 'Sort' }).selectOption('size')
		await expect.poll(() => order(screen)).toEqual(['Beach', 'Coast', 'Alps'])
		await expect(screen.locator('.folder-size__value').first()).toHaveText('8 GB')
		await expect(screen.locator('.folder-size__value').first()).toBeVisible()

		await screen.locator('.folder-filters__direction').click()
		await expect.poll(() => order(screen)).toEqual(['Alps', 'Coast', 'Beach'])

		const header = screen.locator('.folder-sort-header')
		if (viewport.header) {
			await expect(header.getByRole('columnheader', { name: 'Size' })).toHaveAttribute('aria-sort', 'ascending')
			await header.getByRole('button', { name: 'Progress' }).click()
			await expect.poll(() => order(screen)).toEqual(['Alps', 'Coast', 'Beach'])
			await header.getByRole('button', { name: 'Progress' }).click()
			await expect(header.getByRole('columnheader', { name: 'Progress' })).toHaveAttribute('aria-sort', 'descending')
			await expect.poll(() => order(screen)).toEqual(['Beach', 'Alps', 'Coast'])
		} else {
			await expect(header).toBeHidden()
			const scroll = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
			expect(scroll.width).toBeLessThanOrEqual(scroll.client)
		}
	})
}
