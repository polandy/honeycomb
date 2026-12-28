// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { chooseCopyTarget, clearCopyJobs, copyStarted, openCopy, seedPhotos } from './copy.ts'
import { openFolderPicker, putSettings, resetViewState, seriesRead } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { pressBarAction } from './selection-bar.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
/** Enough photos that the grid scrolls on every tested screen, and at least 20, so a copy shows the strip. */
const PHOTOS = 30
const PHONES = [{ width: 390, height: 844 }, { width: 412, height: 915 }]
/** The other sizes where no page may scroll sideways. */
const OTHER_SIZES = [{ width: 360, height: 800 }, { width: 1194, height: 834 }]
const SETUP_TIMEOUT_MS = 90_000

test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true })
withoutSampleFiles()

let user = { username: '', password: '' }

test.beforeEach(async ({ page }) => {
	user = { username: `strip-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, 'Library', user.username)
})

test.afterEach(async ({ page }) => {
	clearCopyJobs()
	await deleteUser(user.username, page)
})

/** Seeds *Alps*, the folder that fills the grid, and *Beach* after it, with one rejected photo for a delete run. */
async function seedLibrary(page: Page) {
	await seedPhotos('Library/Alps', PHOTOS, JPEG, user.username)
	await createFolder(page, 'Library/Beach', user.username)
	const rejected = await upload(page, 'Library/Beach/BEACH_0001.jpg', JPEG, user.username)
	await upload(page, 'Library/Beach/BEACH_0002.jpg', JPEG, user.username)
	const saved = await page.request.put(`${API}/flags`, { data: { flags: [{ fileId: rejected, flag: 'rejected', keepRaw: false }] }, headers: await apiHeaders(page) })
	expect(saved.status()).toBe(200)
	await putSettings(page, { libraryRoots: ['/Library'] })
	await page.goto('/index.php/apps/honeycomb/')
}

/** Culls *Alps* from the navigation's folder picker, without reloading the page. */
async function cullAlps(page: Page) {
	const picker = await openFolderPicker(page)
	await picker.getByRole('treeitem').filter({ hasText: 'Library' }).first().locator('.folder-tree__twisty').click()
	await picker.getByRole('treeitem', { name: 'Alps' }).click()
	await picker.getByRole('button', { name: /^Cull \S+ photos?$/ }).click()
	await expect(page.getByRole('grid', { name: 'Photos' })).toBeVisible()
}

/** Scrolls the grid to its very end, once the series are read and the end row offers its buttons, so no row grows afterwards. */
async function scrollToEnd(page: Page, grid: Locator) {
	await seriesRead(page)
	const endRow = grid.locator('.grid-end-row')
	await expect(endRow.getByRole('button', { name: /^Next folder: Beach/ })).toBeVisible()
	await expect(endRow.getByRole('button', { name: /^(Mark done|Reopen)$/ })).toBeVisible()
	const left = await grid.evaluate((element) => {
		element.scrollTop = element.scrollHeight
		return element.scrollHeight - element.clientHeight - element.scrollTop
	})
	expect(left).toBeLessThanOrEqual(1)
	await expect(endRow).toBeInViewport()
}

/** Fails where the page or the grid scrolls sideways, or an element of the grid reaches past the viewport. */
async function expectNoSidewaysScroll(page: Page, grid: Locator) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'page').toBe(true)
	expect(await grid.evaluate((element) => element.scrollWidth <= element.clientWidth), 'grid').toBe(true)
	expect(await grid.evaluate((element) => [...element.querySelectorAll('*')].filter((each) => each.getBoundingClientRect().right > window.innerWidth + 0.5).map((each) => each.className)), 'past the viewport').toEqual([])
}

/** The button stands wholly above the strip. */
async function expectAbove(button: Locator, strip: Locator) {
	const [buttonBox, stripBox] = [(await button.boundingBox())!, (await strip.boundingBox())!]
	expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(stripBox.y)
}

/** Uses both end row buttons of *Alps* by real taps, above the strip. */
async function useEndRow(page: Page, strip: Locator) {
	const grid = page.getByRole('grid', { name: 'Photos' })
	await scrollToEnd(page, grid)
	const markDone = grid.getByRole('button', { name: 'Mark done', exact: true })
	await expectAbove(markDone, strip)
	await markDone.tap()
	await expect(grid.locator('.grid-end-row').getByRole('button', { name: 'Reopen' })).toBeVisible()
	await scrollToEnd(page, grid)
	const next = grid.getByRole('button', { name: /^Next folder: Beach/ })
	await expectAbove(next, strip)
	await expectNoSidewaysScroll(page, grid)
	await next.tap()
	await expect(grid.getByRole('gridcell', { name: /^BEACH_0002/ })).toBeVisible()
}

/** Starts the delete of the library's one reject and holds the server run's first step, so its strip stays. */
async function startHeldDelete(page: Page) {
	let held = (): void => {}
	const firstHeld = new Promise<void>((resolve) => (held = resolve))
	// Never answered: the run stays running until the page closes.
	await page.route('**/apps/honeycomb/api/v1/library/rejects/run/step', () => held())
	await page.locator('.folders-screen').getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	await dialog.getByRole('button', { name: 'Continue: delete 1' }).click()
	await dialog.getByRole('button', { name: 'Move 1 file to trash' }).click()
	await expect(dialog).toBeHidden()
	await firstHeld
}

for (const viewport of PHONES) {
	test.describe(`${viewport.width}x${viewport.height}`, () => {
		test.use({ viewport, isMobile: true })

		// spec: BROWSE-003.28, DELETE-005.55
		test('a running job strip leaves Mark done and Next folder of the end row free', async ({ page }, testInfo) => {
			test.setTimeout(SETUP_TIMEOUT_MS)
			await seedLibrary(page)
			await startHeldDelete(page)
			await cullAlps(page)
			const strip = page.locator('.job-strip')
			await expect(strip).toBeVisible()
			await scrollToEnd(page, page.getByRole('grid', { name: 'Photos' }))
			await page.screenshot({ path: testInfo.outputPath(`job-strip-end-row-${viewport.width}.png`), animations: 'disabled' })
			await useEndRow(page, strip)
		})

		// spec: BROWSE-003.28, MOVE-006.36
		test('the copy strip leaves Mark done and Next folder of the end row free', async ({ page }, testInfo) => {
			test.setTimeout(SETUP_TIMEOUT_MS)
			await seedLibrary(page)
			await createFolder(page, 'Target', user.username)
			await cullAlps(page)
			const dialog = await openCopy(page, 'all', `Copy ${PHOTOS} photos`)
			await pressBarAction(page, 'Copy…')
			await chooseCopyTarget(dialog, 'Target', 'All files')
			const started = copyStarted(page)
			await dialog.getByRole('button', { name: `Copy ${PHOTOS} files` }).click()
			await started
			const strip = page.locator('.job-strip')
			await expect(strip).toBeVisible()
			await page.getByRole('button', { name: /^Select(:|$)/ }).click()
			await expect(page.locator('.selection-bar')).toBeHidden()
			await scrollToEnd(page, page.getByRole('grid', { name: 'Photos' }))
			await page.screenshot({ path: testInfo.outputPath(`copy-strip-end-row-${viewport.width}.png`), animations: 'disabled' })
			await useEndRow(page, strip)
		})
	})
}

for (const viewport of OTHER_SIZES) {
	test.describe(`${viewport.width}x${viewport.height}`, () => {
		test.use({ viewport })

		// spec: BROWSE-003.28
		test('the grid with a job strip does not scroll sideways', async ({ page }) => {
			test.setTimeout(SETUP_TIMEOUT_MS)
			await seedLibrary(page)
			await startHeldDelete(page)
			await cullAlps(page)
			await expect(page.locator('.job-strip')).toBeVisible()
			const grid = page.getByRole('grid', { name: 'Photos' })
			await scrollToEnd(page, grid)
			await expectNoSidewaysScroll(page, grid)
		})
	})
}
