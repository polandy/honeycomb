// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'

const ROOT = '/Photos'
const YEARS = 30
const TARGET = 'Year 29'
const SCROLLED_TO = 600
const VIEWPORTS = [
	{ name: 'a phone', width: 390, height: 844 },
	{ name: 'a tablet', width: 1194, height: 834 },
	{ name: 'a desktop', width: 1440, height: 900 },
]

let nextId = 9800

/** A folder row with photos. */
function folder(path: string) {
	return { fileId: ++nextId, root: ROOT, path, photos: 12, bytes: 3_000_000_000, rawBytes: 0, picked: 4, rejected: 2, undecided: 6, unflagged: 6, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [], shotDays: [], permissions: 31, done: null }
}

/** Opens *Folders* with `YEARS` years of two days each under one root. */
async function openList(page: Page): Promise<Locator> {
	const years = Array.from({ length: YEARS }, (_, index) => `Year ${String(index).padStart(2, '0')}`)
	const folders = years.flatMap((year) => [folder(`${ROOT}/${year}/Day 1`), folder(`${ROOT}/${year}/Day 2`)])
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders, nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const screen = page.locator('.folders-screen')
	await expect(screen.getByRole('button', { name: `Open ${TARGET}` })).toBeVisible()
	return screen
}

const scrollTopOf = (screen: Locator) => screen.evaluate((element) => element.scrollTop)
/** Resolves once the list stands at `top`; the screen sets it a render after the level shows. */
const reaches = (page: Page, top: number) => page.waitForFunction((value) => document.querySelector('.folders-screen')?.scrollTop === value, top)

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

for (const viewport of VIEWPORTS) {
	test.describe(`on ${viewport.name}`, () => {
		test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.width < 1440, isMobile: viewport.width < 1440 })

		// spec: FOLDERS-009.32
		test('opens a level at its top and brings the parent back at its scroll', async ({ page }) => {
			const screen = await openList(page)
			await screen.evaluate((element, top) => {
				element.scrollTop = top
			}, SCROLLED_TO)
			expect(await scrollTopOf(screen)).toBe(SCROLLED_TO)

			await screen.getByRole('button', { name: `Open ${TARGET}` }).evaluate((button) => (button as HTMLElement).click())
			await expect(screen.getByRole('button', { name: 'Open Day 1' }).or(screen.getByText('Day 1').first())).toBeVisible()
			await reaches(page, 0)
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

			await screen.locator('.folder-breadcrumb__crumb', { hasText: 'Photos' }).click()
			await expect(screen.getByRole('button', { name: `Open ${TARGET}` })).toBeVisible()
			await reaches(page, SCROLLED_TO)
		})
	})
}
