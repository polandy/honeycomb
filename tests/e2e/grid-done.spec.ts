// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { expectTouchTargets } from './touch-targets.ts'

const PHONE = { width: 390, height: 844 }
const PAUSE_AHEAD_MS = 1000
const API = '/index.php/apps/honeycomb/api/v1'

/** Culls `Trip` of a new root that also holds `Zulu`, after it in tree order, from *Folders*; returns the root. */
async function cullTrip(page: Page) {
	await page.clock.install()
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const root = `Grid done ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await createFolder(page, `${root}/Trip`)
	await createFolder(page, `${root}/Zulu`)
	await upload(page, `${root}/Trip/IMG_0001.jpg`, JPEG)
	await upload(page, `${root}/Trip/IMG_0002.jpg`, JPEG)
	await upload(page, `${root}/Zulu/IMG_0003.jpg`, JPEG)
	await putSettings(page, { libraryRoots: [`/${root}`] })
	await page.reload()
	await page.locator('.folders-screen').getByRole('button', { name: 'Cull Trip' }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	return root
}

/** Picks both photos of the grid, closes *Cull finished* and leaves selection mode. */
async function decideAll(page: Page) {
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	for (const name of ['IMG_0001, JPG only', 'IMG_0002, JPG only']) {
		await grid.getByRole('gridcell', { name }).click()
	}
	await page.getByRole('button', { name: 'Pick', exact: true }).click()
	const card = page.getByRole('dialog', { name: 'Cull finished' })
	await card.getByRole('button', { name: 'Close' }).click()
	await expect(card).toBeHidden()
	await page.getByRole('button', { name: 'Done', exact: true }).click()
	await expect(page.getByRole('button', { name: 'Select all (filtered)' })).toBeHidden()
}

/** Asks to mark Trip done once both photos are decided, marks it, undoes, marks again and reopens. */
async function markTripDone(page: Page, name: string, testInfo: { outputPath(file: string): string }) {
	const markButton = page.locator('[data-mark-done]')
	await expect(markButton).toHaveAttribute('data-tip', '2 photos are still undecided; the folder can be marked done anyway')
	await decideAll(page)
	const prompt = page.locator('[data-done-prompt]')
	await expect(prompt).toContainText('All 2 photos decided')
	await expect(markButton).toHaveClass(/button-vue--primary/)
	await page.screenshot({ path: testInfo.outputPath(`grid-done-prompt-${name}.png`), animations: 'disabled' })

	const pageNow = await page.evaluate(() => performance.timeOrigin + performance.now())
	await page.clock.pauseAt(pageNow + PAUSE_AHEAD_MS)
	await prompt.getByRole('button', { name: 'Mark done' }).click()
	const toast = page.getByRole('status').filter({ hasText: 'Marked Trip done' })
	await expect(toast).toBeVisible()
	await expect(prompt).toBeHidden()
	await expect(page.locator('[data-done-badge]')).toHaveText(/^Done · \d{4}-\d{2}-\d{2}$/)
	const band = page.locator('[data-done-band]')
	await expect(band).toContainText('Zulu · 1 undecided')
	await page.screenshot({ path: testInfo.outputPath(`grid-done-band-${name}.png`), animations: 'disabled' })
	await toast.getByRole('button', { name: 'Undo' }).click()
	await expect(band).toBeHidden()
	await expect(markButton).toBeVisible()

	await markButton.click()
	await expect(band).toBeVisible()
	// The grid's end row offers Reopen too; this is the toolbar's.
	await page.locator('[data-reopen]').click()
	const reopened = page.getByRole('status').filter({ hasText: 'Reopened Trip' })
	await expect(reopened).toBeVisible()
	await expect(reopened.getByRole('button', { name: 'Undo' })).toHaveCount(0)
	await expect(page.locator('[data-done-badge]')).toBeHidden()
	await expect(markButton).toBeVisible()
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: FOLDERS-008.15, FOLDERS-008.16, FOLDERS-008.17, FOLDERS-008.18
test('marks the open folder done from the grid once its last photo is decided, with Undo and Reopen', async ({ page }, testInfo) => {
	await cullTrip(page)

	await markTripDone(page, 'desktop', testInfo)
})

/** Trip's undecided and unflagged photos as the folder list answers them. */
async function tripCounts(page: Page, root: string): Promise<unknown> {
	const response = await page.request.get(`${API}/library/folders`, { params: { root: `/${root}` }, headers: await apiHeaders(page) })
	expect(response.status()).toBe(200)
	const { folders } = await response.json() as { folders: { path: string, undecided: number, unflagged: number }[] }
	const trip = folders.find((folder) => folder.path === `/${root}/Trip`)
	return trip && { undecided: trip.undecided, unflagged: trip.unflagged }
}

// spec: FOLDERS-006.19
test('counts the unflagged photos of a folder marked done as decided, and as undecided again once reopened', async ({ page }) => {
	const root = await cullTrip(page)
	const progress = page.locator('.cull-progress__count')
	await expect(progress).toHaveText('0 of 2 photos decided')

	await page.locator('[data-mark-done]').click()
	await expect(page.getByRole('status').filter({ hasText: 'Marked Trip done' })).toBeVisible()
	await expect(progress).toHaveText('2 of 2 photos decided')
	expect(await tripCounts(page, root)).toEqual({ undecided: 0, unflagged: 2 })

	await page.locator('[data-reopen]').click()
	await expect(page.getByRole('status').filter({ hasText: 'Reopened Trip' })).toBeVisible()
	await expect(progress).toHaveText('0 of 2 photos decided')
	expect(await tripCounts(page, root)).toEqual({ undecided: 2, unflagged: 2 })
})

// spec: FOLDERS-008.21
test('opens the next open folder from the done band', async ({ page }) => {
	await cullTrip(page)
	await page.locator('[data-mark-done]').click()
	await expect(page.getByRole('status').filter({ hasText: 'Marked Trip done with 2 photos undecided' })).toBeVisible()

	await page.locator('[data-done-band]').getByRole('button', { name: 'Open next folder' }).click()

	await expect(page.getByRole('gridcell', { name: 'IMG_0003, JPG only' })).toBeVisible()
})

// spec: FOLDERS-008.20
test('keeps the folder open and shows an error when marking it done fails', async ({ page }) => {
	await cullTrip(page)
	await page.route('**/apps/honeycomb/api/v1/library/folders/*/done', (route) => route.fulfill({ status: 500 }))

	await page.locator('[data-mark-done]').click()

	await expect(page.getByText('Could not mark Trip done.')).toBeVisible()
	await expect(page.locator('[data-mark-done]')).toBeVisible()
	await expect(page.locator('[data-done-badge], [data-done-band]')).toHaveCount(0)
})

test.describe('on a phone', () => {
	test.use({ hasTouch: true })

	// spec: FOLDERS-008.22
	test('asks in a bottom card and offers touch-sized buttons', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE)
		await cullTrip(page)
		await expectTouchTargets(page.locator('.grid-toolbar'), 'grid toolbar with Mark done on a phone')
		await decideAll(page)
		const prompt = page.locator('[data-done-prompt]')
		const box = (await prompt.boundingBox())!
		expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height)
		expect(box.y).toBeGreaterThan(PHONE.height / 2)
		await expectTouchTargets(prompt, 'done prompt on a phone')
		for (const scheme of SCHEMES) {
			await page.emulateMedia({ colorScheme: scheme })
			await expectAccessible(page, `done prompt on a phone, ${scheme}`)
		}
		await page.screenshot({ path: testInfo.outputPath('grid-done-prompt-phone.png'), animations: 'disabled' })

		await prompt.getByRole('button', { name: 'Mark done' }).click()
		const band = page.locator('[data-done-band]')
		await expect(band).toContainText('Zulu · 1 undecided')
		await expectTouchTargets(band, 'done band on a phone')
		for (const scheme of SCHEMES) {
			await page.emulateMedia({ colorScheme: scheme })
			await expectAccessible(page, `done band on a phone, ${scheme}`)
		}
		await page.screenshot({ path: testInfo.outputPath('grid-done-band-phone.png'), animations: 'disabled' })
	})
})
