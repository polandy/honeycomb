// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const ROOT = 'Library'
const FOLDERS: Record<string, number> = { 'Day 1': 2, 'Day 2': 1 }
const NOT_A_PHOTO = 999_999_999
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1194, height: 834 }, isMobile: true, hasTouch: true },
	'phone-390': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
	'phone-360': { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let secondPhoto = 0
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `position-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, ...Object.keys(FOLDERS).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	for (const [folder, photos] of Object.entries(FOLDERS)) {
		for (let photo = 1; photo <= photos; photo++) {
			const id = await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, JPEG, user.username)
			if (folder === 'Day 1' && photo === 2) {
				secondPhoto = id
			}
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

// SQLite refuses the deletion while a request of the page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Stores the Browse position as the app writes it. */
async function storePosition(page: Page, path: string, fileId: number | null) {
	const response = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', {
		data: { viewState: { browse_position: { path, subfolders: false, fileId } } },
		headers: await apiHeaders(page),
	})
	expect(response.status(), await response.text()).toBe(200)
}

/** Opens the app anew and presses an entry of the navigation. */
async function pressEntry(page: Page, name: 'Browse' | 'Folders') {
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name, exact: true }).click()
}

/** Loads the app, leaves for *Folders* and presses *Browse*. */
async function leaveAndReturn(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await appSettled(page)
	await pressEntry(page, 'Folders')
	await expect(page.getByRole('button', { name: 'More for Day 1' })).toBeVisible()
	await pressEntry(page, 'Browse')
}

/** Asserts that the page does not scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
	const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
	expect(scroll).toBeLessThanOrEqual(client)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-004.1
		test('returns to the same folder and photo after leaving Browse for Folders', async ({ page }, testInfo) => {
			await storePosition(page, `/${ROOT}/Day 1`, secondPhoto)
			await leaveAndReturn(page)

			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(grid.getByRole('gridcell')).toHaveCount(2)
			await expect(grid.getByRole('gridcell', { name: /^IMG_0002,/ })).toBeFocused()
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath(`browse-position-${name}.png`) })
		})

		// spec: BROWSE-004.3
		test('focuses the first photo when the photo of the position is gone', async ({ page }) => {
			await storePosition(page, `/${ROOT}/Day 1`, NOT_A_PHOTO)
			await leaveAndReturn(page)

			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(grid.getByRole('gridcell')).toHaveCount(2)
			await expect(grid.getByRole('gridcell', { name: /^IMG_0001,/ })).toHaveAttribute('tabindex', '0')
			await expect(grid.getByRole('gridcell', { name: /^IMG_0002,/ })).toHaveAttribute('tabindex', '-1')
		})

		// spec: BROWSE-004.4
		test('opens the first folder with a note when the folder of the position is gone', async ({ page }, testInfo) => {
			await storePosition(page, `/${ROOT}/Gone`, null)
			await leaveAndReturn(page)

			await expect(page.getByText('The last folder is no longer there')).toBeVisible()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath(`browse-position-gone-${name}.png`) })
		})
	})
}
