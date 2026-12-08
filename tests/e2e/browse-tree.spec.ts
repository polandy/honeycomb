// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

/** A library root without photos of its own: a year with a trip of two days, and a folder beside the year. */
const PHOTOS: Record<string, number> = { '2024/Iceland/Day 1': 2, '2024/Iceland/Day 2': 1, Jura: 1 }
const ROOT = 'Library'
// The reference devices from 1,000 px on, where the tree stands beside the grid (docs/dev/plan.md Reference devices).
const PAUSE_AHEAD_MS = 1000
const DEVICES = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'ipad-mini-landscape', width: 1133, height: 744 }]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `tree-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, `${ROOT}/2024`, `${ROOT}/2024/Iceland`, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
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

/** Clicks the navigation's entry, opening the navigation where it starts closed. */
async function navigate(page: Page, entry: string) {
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: entry, exact: true }).click()
}

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: APP-001.38, BROWSE-001.1, BROWSE-001.3, BROWSE-001.5, BROWSE-001.11, BROWSE-004.5
		test('opens Browse from the navigation and moves through the folder tree by keyboard', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			// Browse opens the first folder of the summaries Folders shows.
			await expect(page.getByRole('button', { name: 'More for Jura' })).toBeVisible()
			await navigate(page, 'Browse')

			const tree = page.getByRole('tree', { name: 'Folders' })
			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Day 1/)
			await expect(grid.getByRole('gridcell')).toHaveCount(2)
			await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Browse' })).toHaveAttribute('aria-pressed', 'true')
			await expect(tree.getByRole('treeitem')).toHaveText([/^2024/, /^Iceland/, /^Day 1/, /^Day 2/, /^Jura/])
			await page.screenshot({ path: testInfo.outputPath(`browse-tree-${device.name}.png`) })

			await tree.getByRole('treeitem', { selected: true }).focus()
			await page.keyboard.press('ArrowDown')
			await page.keyboard.press('Enter')

			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Day 2/)
			await expect(grid.getByRole('gridcell')).toHaveCount(1)
			await expect(page.getByRole('status').filter({ hasText: 'Day 2, 1 photo' })).toBeAttached()
			await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Browse' })).toHaveAttribute('aria-pressed', 'true')

			await page.getByRole('button', { name: 'Folder tree', exact: true }).click()
			await expect(tree).toBeHidden()
			await page.getByRole('button', { name: 'Folder tree', exact: true }).click()
			await expect(tree).toBeVisible()
		})

		// spec: FOLDERS-007.32, BROWSE-001.5, BROWSE-001.11
		test('keeps the tree in the Cull view and opens a folder from the Folders menu in Browse', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await appSettled(page)
			await page.getByRole('button', { name: 'More for Jura' }).click()
			await page.getByRole('dialog').getByRole('button', { name: 'Browse', exact: true }).click()

			const tree = page.getByRole('tree', { name: 'Folders' })
			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Jura/)
			await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Cull' }).click()
			await tree.getByRole('treeitem', { selected: true }).focus()
			for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) {
				await page.keyboard.press(key)
			}

			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Day 1/)
			await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Cull' })).toHaveAttribute('aria-pressed', 'true')
			await page.screenshot({ path: testInfo.outputPath(`cull-tree-${device.name}.png`) })
		})

		// spec: XMP-008.24, XMP-008.26
		test('writes a waiting sidecar when the tree switches folders, and asks only when the write fails', async ({ page }, testInfo) => {
			// Each device rates differently, so the second run still changes the picture the first one rated.
			const rating = String(DEVICES.indexOf(device) + 2)
			await page.clock.install()
			await page.goto('/index.php/apps/honeycomb/')
			await expect(page.getByRole('button', { name: 'More for Jura' })).toBeVisible()
			await navigate(page, 'Browse')
			const tree = page.getByRole('tree', { name: 'Folders' })
			const grid = page.getByRole('grid', { name: 'Photos' })
			const leave = page.getByRole('dialog', { name: 'Leave with unsaved decisions?' })
			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Day 1/)
			// A paused clock holds each write until the switch flushes it, however slow the device.
			const pageNow = await page.evaluate(() => performance.timeOrigin + performance.now())
			await page.clock.pauseAt(pageNow + PAUSE_AHEAD_MS)

			await grid.getByRole('gridcell').first().focus()
			await page.keyboard.press(rating)
			await expect(page.locator('#content-vue[data-writes-pending]')).toBeAttached()
			const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/sidecars') && response.request().method() === 'PUT')
			await tree.getByRole('treeitem', { name: /^Day 2/ }).click()
			expect((await saved).status()).toBe(200)
			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Day 2/)
			await expect(leave).toBeHidden()

			await page.route('**/apps/honeycomb/api/v1/sidecars', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 500, body: '' }) : route.continue()))
			await expect(page.getByRole('status').filter({ hasText: 'Day 2, 1 photo' })).toBeAttached()
			await expect(grid.getByRole('gridcell')).toHaveCount(1)
			await grid.getByRole('gridcell').first().focus()
			await page.keyboard.press(rating)
			await expect(page.locator('#content-vue[data-writes-pending]')).toBeAttached()
			await tree.getByRole('treeitem', { name: /^Jura/ }).click()
			// The click has flushed the write; a running clock lets the dialog finish its enter transition.
			await page.clock.resume()
			await expect(leave).toBeVisible()
			await expect(leave).toContainText('Some decisions could not be saved and were taken back.')
			await page.screenshot({ path: testInfo.outputPath(`switch-failed-${device.name}.png`), animations: 'disabled' })
			await leave.getByRole('button', { name: 'Cancel' }).click()
			await expect(leave).toBeHidden()
			await expect(tree.getByRole('treeitem', { selected: true })).toHaveText(/^Day 2/)
		})
	})
}
