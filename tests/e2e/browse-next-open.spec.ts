// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { endCardButtons, switchToCull } from './end-card.ts'
import { apiHeaders, createFolder, folderIdOf, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

/** Alps, then Birch (done), then Trip in tree order. */
const PHOTOS: Record<string, number> = { Alps: 2, Birch: 1, Trip: 1 }
const ROOT = 'Library'

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `open-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	for (const [folder, photos] of Object.entries(PHOTOS)) {
		for (let photo = 1; photo <= photos; photo++) {
			await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, withCaptureTime(JPEG, `2026:10:12 1${photo}:00:00`), user.username)
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	await markDone(page, 'Birch')
})

/** Marks the folder done through the API, as *Mark done* does. */
async function markDone(page: Page, folder: string) {
	const id = await folderIdOf(page, `${ROOT}/${folder}`, user.username)
	const marked = await page.request.put(`/index.php/apps/honeycomb/api/v1/library/folders/${id}/done`, { data: { photos: PHOTOS[folder] }, headers: await apiHeaders(page) })
	expect(marked.status(), await marked.text()).toBeLessThan(300)
}

/** Opens Browse on Alps and its loupe at the end card. */
async function openEndCard(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: 'More for Trip' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await switchToCull(page)
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
}

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

// spec: BROWSE-003.27
test('offers the first folder that is not done at the end of the loupe and opens it, the done folder skipped', async ({ page }, testInfo) => {
	await openEndCard(page)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await expect(page.locator('.grid-end-row')).toContainText('End of Alps')
	await expect(page.locator('.grid-end-row').getByRole('button', { name: /^Next folder: Trip ›/ })).toBeVisible()
	await page.locator('.grid-end-row').screenshot({ path: testInfo.outputPath('end-row-next-open.png') })

	await grid.getByRole('gridcell', { name: /^IMG_0002/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('ArrowRight')
	const card = loupe.locator('.loupe-end-card')
	await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
	expect(await endCardButtons(card)).toEqual(['Mark done and open next ›', 'Mark done', 'Back to the last photo', 'Next folder Trip'])

	await card.screenshot({ path: testInfo.outputPath('end-card-next-open.png') })
	await card.getByRole('button', { name: 'Next folder Trip' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
	await expect(card).toBeHidden()
	await page.keyboard.press('ArrowRight')
	await expect(card.locator('.loupe-end-card__title')).toHaveText('End of the library.')
})

// spec: BROWSE-003.27
test('says no open folder is left when every later folder is done', async ({ page }, testInfo) => {
	await markDone(page, 'Trip')
	await openEndCard(page)
	const endRow = page.locator('.grid-end-row')
	await expect(endRow).toContainText('No open folder is left.')
	await expect(endRow.getByRole('button', { name: /^Next folder/ })).toBeHidden()
	await endRow.screenshot({ path: testInfo.outputPath('end-row-none-open.png') })

	await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0002/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('ArrowRight')
	const card = loupe.locator('.loupe-end-card')
	await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
	await expect(card).toContainText('No open folder is left.')
	await card.screenshot({ path: testInfo.outputPath('end-card-none-open.png') })
})
