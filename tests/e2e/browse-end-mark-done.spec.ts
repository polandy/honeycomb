// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { endCardButtons } from './end-card.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const ROOT = 'Library'
const FILES = { '01_March': ['IMG_0001.jpg'], '01_March/05': ['IMG_0002.jpg', 'IMG_0003.jpg'], '02_April': ['IMG_0004.jpg'] }
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 900 } },
	'ipad-landscape': { viewport: { width: 1194, height: 834 }, isMobile: true, hasTouch: true },
}

/** Taps where the device has touch, clicks where it has a mouse. */
function hit(target: Locator, touch: boolean): Promise<void> {
	return touch ? target.tap() : target.click()
}

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `end-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, ...Object.keys(FILES).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	let hour = 0
	for (const [folder, names] of Object.entries(FILES)) {
		for (const name of names) {
			// Hours apart, so the photos form no series.
			await upload(page, `${ROOT}/${folder}/${name}`, withCaptureTime(JPEG, `2026:03:12 ${String(10 + hour++).padStart(2, '0')}:00:00`), user.username)
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

// SQLite refuses the deletion while a request of the page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)
		const touch = device.hasTouch === true

		// spec: BROWSE-003.16
		test('marks a folder with its subfolders done from the loupe\'s end card while photos are undecided', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			await expect(page.getByRole('button', { name: 'More for 02_April' })).toBeVisible()
			await appSettled(page)
			// Holds the stored Browse position back until the test releases it, the late load the switch must wait for.
			let release = (): void => {}
			const released = new Promise<void>((resolve) => {
				release = resolve
			})
			await page.route('**/apps/honeycomb/api/v1/view-state', async (route) => {
				if (route.request().method() !== 'GET') {
					return route.fallback()
				}
				await released
				return route.continue()
			})
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await hit(toggle, touch)
			}
			await hit(page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }), touch)
			const tree = page.getByRole('complementary', { name: 'Folder tree' })
			const subfolders = tree.getByRole('switch', { name: 'Include subfolders' })
			await expect(subfolders).toBeDisabled()
			release()
			await expect(subfolders).toBeEnabled()
			if (!await subfolders.isChecked()) {
				await hit(tree.getByText('Include subfolders', { exact: true }), touch)
			}
			await expect(subfolders).toBeChecked()
			await hit(tree.getByRole('treeitem', { name: /^01_March/ }), touch)
			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(grid.getByRole('gridcell')).toHaveCount(3)

			await hit(grid.getByRole('gridcell', { name: /^IMG_0003/ }), touch)
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await hit(loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }), touch)
			await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of 01_March.')
			await expect(card).toContainText('0 of 3 decided.')
			expect(await endCardButtons(card)).toEqual(['Mark done and open next ›', 'Mark done', 'Back to the last photo', 'Next folder: 02_April'])

			await hit(card.getByRole('button', { name: 'Mark done', exact: true }), touch)
			await expect(page.getByText('Marked 2 folders done')).toBeVisible()
			await expect(card).toContainText('All 2 folders done')
			expect(await endCardButtons(card)).toEqual(['Open next folder ›', 'Reopen', 'Back to the last photo', 'Next folder: 02_April'])
		})
	})
}
