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
// The reference devices below 1,000 px, where the tree is a drawer or a bottom sheet (docs/dev/plan.md Reference devices).
const PHONES = [{ name: 'pixel-9-pro', width: 427, height: 952 }, { name: 'phone-390', width: 390, height: 844 }]
const TABLETS = [{ name: 'ipad-mini-portrait', width: 744, height: 1133 }, { name: 'ipad-pro-11-portrait', width: 834, height: 1210 }]
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12
/** The least height of a touch target (docs/dev/plan.md Reference devices, rule 3). */
const TOUCH_PX = 44

test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true, isMobile: true })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `drawer-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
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

/** Opens *Browse* from the navigation, which starts closed below 1,024 px, on the first folder *Day 1*. */
async function openBrowse(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: 'More for Jura' })).toBeVisible()
	await appSettled(page)
	await page.locator('.app-navigation-toggle').click()
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
	}
}

/** How many rows the toolbar's visible controls fill. */
async function toolbarRows(toolbar: Locator): Promise<number> {
	return toolbar.evaluate((element, tolerance) => {
		const centres = [...element.querySelectorAll('button, .cull-progress__count, .grid-toolbar__count')]
			.map((each) => each.getBoundingClientRect())
			.filter((box) => box.width > 0 && box.height > 0)
			.map((box) => box.top + box.height / 2)
			.sort((a, b) => a - b)
		return centres.filter((centre, i) => i === 0 || centre - centres[i - 1]! > tolerance).length
	}, ROW_TOLERANCE_PX)
}

/** Neither the page nor the toolbar scrolls sideways, and no control of the toolbar leaves the viewport. */
async function expectNoOverflow(page: Page, toolbar: Locator, width: number): Promise<void> {
	expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page').toBeLessThanOrEqual(width)
	expect(await toolbar.evaluate((element) => element.scrollWidth - element.clientWidth), 'toolbar').toBeLessThanOrEqual(0)
	const right = await toolbar.evaluate((element) => Math.max(...[...element.querySelectorAll('button')]
		.map((each) => each.getBoundingClientRect())
		.filter((box) => box.width > 0)
		.map((box) => box.right)))
	expect(right, 'toolbar controls').toBeLessThanOrEqual(width)
}

for (const device of TABLETS) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: BROWSE-001.6
		test('opens the tree as a drawer from the folder button, closes it by a choice or Esc', async ({ page }, testInfo) => {
			await openBrowse(page)
			const folderButton = page.getByRole('button', { name: 'Folders, current: Day 1' })
			const drawer = page.getByRole('dialog', { name: 'Folders' })
			await expect(page.getByRole('tree', { name: 'Folders' })).toBeHidden()
			await expect(page.getByRole('button', { name: 'Folder tree', exact: true })).toBeHidden()
			await expectNoOverflow(page, page.locator('.grid-toolbar'), device.width)

			await folderButton.click()
			const tree = drawer.getByRole('tree', { name: 'Folders' })
			await expect(tree.getByRole('treeitem', { selected: true })).toBeFocused()
			const box = (await drawer.boundingBox())!
			expect(box.x, 'drawer at the left edge').toBe(0)
			expect(box.width, 'drawer leaves the page in view').toBeLessThan(device.width / 2)
			expect(box.y + box.height, 'drawer down to the bottom').toBeGreaterThanOrEqual(device.height - 1)
			await page.screenshot({ path: testInfo.outputPath(`browse-drawer-${device.name}.png`) })

			await tree.getByRole('treeitem', { name: /^Day 2/ }).click()
			await expect(drawer).toBeHidden()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
			const dayTwo = page.getByRole('button', { name: 'Folders, current: Day 2' })
			await expect(dayTwo).toBeFocused()

			await dayTwo.click()
			await expect(drawer).toBeVisible()
			await page.keyboard.press('Escape')
			await expect(drawer).toBeHidden()
			await expect(dayTwo).toBeFocused()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
		})
	})
}

for (const device of PHONES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height } })

		// spec: BROWSE-001.13, GRID-001.30
		test('keeps the Browse toolbar to two rows, the view switch and Mark done in the More menu', async ({ page }, testInfo) => {
			await openBrowse(page)
			const toolbar = page.locator('.grid-toolbar')

			expect(await toolbarRows(toolbar), 'toolbar rows').toBe(2)
			await expectNoOverflow(page, toolbar, device.width)
			for (const name of ['Folders, current: Day 1', 'Select', 'More']) {
				await expect(toolbar.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
			}
			await expect(toolbar.getByRole('button', { name: /^Filters/ })).toBeInViewport({ ratio: 1 })
			await expect(toolbar.getByRole('group', { name: 'View' })).toBeHidden()
			await expect(toolbar.locator('[data-mark-done]')).toBeHidden()
			await page.screenshot({ path: testInfo.outputPath(`browse-toolbar-${device.name}.png`) })

			await toolbar.getByRole('button', { name: 'More', exact: true }).click()
			await expect(page.getByRole('button', { name: 'Switch to Cull view' })).toBeVisible()
			await expect(page.getByRole('button', { name: 'Mark done', exact: true })).toBeVisible()
			await page.screenshot({ path: testInfo.outputPath(`browse-more-${device.name}.png`) })
		})

		// spec: BROWSE-001.7
		test('opens the tree as a bottom sheet with touch-sized rows, closed by the scrim', async ({ page }, testInfo) => {
			await openBrowse(page)
			await page.getByRole('button', { name: 'Folders, current: Day 1' }).click()
			const sheet = page.getByRole('dialog', { name: 'Folders' })
			const rows = sheet.getByRole('treeitem')
			await expect(rows).toHaveText([/^Iceland/, /^Day 1/, /^Day 2/, /^Jura/])

			const box = (await sheet.boundingBox())!
			expect(box.x, 'sheet spans the width').toBe(0)
			expect(box.width, 'sheet spans the width').toBe(device.width)
			expect(box.y + box.height, 'sheet at the bottom').toBeCloseTo(device.height, 0)
			expect(box.y, 'sheet leaves the page above it').toBeGreaterThan(0)
			for (const each of await rows.all()) {
				expect((await each.boundingBox())!.height, 'row height').toBeGreaterThanOrEqual(TOUCH_PX)
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page').toBeLessThanOrEqual(device.width)
			await page.screenshot({ path: testInfo.outputPath(`browse-sheet-${device.name}.png`) })

			await page.mouse.click(device.width / 2, box.y / 2)
			await expect(sheet).toBeHidden()
			await expect(page.getByRole('button', { name: 'Folders, current: Day 1' })).toBeVisible()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
		})
	})
}
