// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState, viewStateSaved } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

/** A library root with a trip of two days. */
const PHOTOS: Record<string, number> = { 'Iceland/Day 1': 2, 'Iceland/Day 2': 1 }
const ROOT = 'Library'
const DAY_1 = `#/browse/${ROOT}/Iceland/Day%201?v=1`
const DAY_2 = `#/browse/${ROOT}/Iceland/Day%202?v=1`
// The reference devices from 1,000 px on, where the tree stands beside the grid (docs/dev/plan.md Reference devices).
const DEVICES = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'ipad-mini-landscape', width: 1133, height: 744 }]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `address-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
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

/** Opens the app at `hash` in a new page load, as a pasted address or a new visit does, and waits until it has settled. */
async function openAt(page: Page, hash: string) {
	// A goto that changes only the hash would stay in the open page.
	await page.goto('about:blank')
	await page.goto(`/index.php/apps/honeycomb/${hash}`)
	await appSettled(page)
}

/** The folder the tree has selected. */
const selected = (page: Page) => page.getByRole('tree', { name: 'Folders' }).getByRole('treeitem', { selected: true })

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: BROWSE-006.3
		test('names the folder in the address, and Back and Forward step between the folders opened', async ({ page }, testInfo) => {
			await openAt(page, DAY_1)
			await expect(selected(page)).toHaveText(/^Day 1/)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)

			await page.getByRole('tree', { name: 'Folders' }).getByRole('treeitem', { name: /^Day 2/ }).click()
			await expect(selected(page)).toHaveText(/^Day 2/)
			await expect(page).toHaveURL(new RegExp(`${DAY_2.replace(/[?]/g, '\\?')}$`))

			await page.goBack()
			await expect(selected(page)).toHaveText(/^Day 1/)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
			await page.screenshot({ path: testInfo.outputPath(`browse-back-${device.name}.png`) })

			await page.goForward()
			await expect(selected(page)).toHaveText(/^Day 2/)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
		})

		// spec: BROWSE-006.1, BROWSE-006.7
		test('opens the loupe again on the photo the address names after a reload', async ({ page }, testInfo) => {
			await openAt(page, DAY_1)
			await page.getByRole('gridcell', { name: 'IMG_0002, JPG only' }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
			const saved = viewStateSaved(page)
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await saved
			await expect(page).toHaveURL(/#\/browse\/Library\/Iceland\/Day%201\?v=1&photo=\d+$/)

			await page.reload()
			await appSettled(page)

			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
			await expect(loupe.getByRole('img', { name: 'IMG_0002' })).toHaveJSProperty('complete', true)
			await page.screenshot({ path: testInfo.outputPath(`browse-address-loupe-${device.name}.png`) })
		})

		// spec: BROWSE-004.1
		test('reopens the last folder from the navigation\'s Browse in a new visit', async ({ page }, testInfo) => {
			const saved = viewStateSaved(page)
			await openAt(page, DAY_2)
			await expect(selected(page)).toHaveText(/^Day 2/)
			await saved

			await openAt(page, '')
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await toggle.click()
			}
			await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()

			await expect(selected(page)).toHaveText(/^Day 2/)
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
			await page.screenshot({ path: testInfo.outputPath(`browse-position-${device.name}.png`) })
		})

		// spec: BROWSE-006.10
		test('opens the first folder with a note for an address whose folder is gone', async ({ page }, testInfo) => {
			await openAt(page, `#/browse/${ROOT}/Gone?v=1`)

			await expect(page.getByText('This folder is no longer there')).toBeVisible()
			await expect(selected(page)).toHaveText(/^Day 1/)
			await page.screenshot({ path: testInfo.outputPath(`browse-address-gone-${device.name}.png`) })
		})
	})
}
