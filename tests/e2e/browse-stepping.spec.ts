// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

/** Two folders side by side in the tree, Alps first. */
const PHOTOS: Record<string, number> = { Alps: 2, Trip: 1 }
const ROOT = 'Library'
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 900 } },
	'ipad-mini-portrait': { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
	'pixel-portrait': { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}
const fileIds: Record<string, number[]> = {}
const consoleErrors: string[] = []
const positionPuts: { path: string, fileId: number | null }[] = []

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	consoleErrors.length = 0
	positionPuts.length = 0
	page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))
	page.on('request', (request) => {
		const position = request.method() === 'PUT' && request.url().endsWith('/view-state') ? request.postDataJSON()?.viewState?.browse_position : undefined
		if (position !== undefined) {
			positionPuts.push({ path: position.path, fileId: position.fileId })
		}
	})
	user = { username: `step-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	for (const [folder, photos] of Object.entries(PHOTOS)) {
		fileIds[folder] = []
		for (let photo = 1; photo <= photos; photo++) {
			// Hours apart, so the photos form no series and its hint stays away.
			fileIds[folder]!.push(await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, withCaptureTime(JPEG, `2026:10:12 1${photo}:00:00`), user.username))
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

// SQLite refuses the deletion while a request of the page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Opens Browse from the navigation, which opens the tree's first folder. */
async function openBrowse(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	// Browse opens the first folder of the summaries Folders shows.
	await expect(page.getByRole('button', { name: 'More for Trip' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-003.1, BROWSE-003.2, BROWSE-003.4, BROWSE-003.5, BROWSE-003.6, GRID-001.36, LOUPE-001.37
		test('steps from the grid\'s end row and the loupe\'s end card to the next folder and back by Alt+Up', async ({ page }, testInfo) => {
			await openBrowse(page)
			const grid = page.getByRole('grid', { name: 'Photos' })
			const endRow = page.locator('.grid-end-row')
			await expect(endRow).toContainText('End of Alps')
			await expect(endRow.getByRole('button', { name: /^Next folder: Trip ›/ })).toBeVisible()
			await endRow.scrollIntoViewIfNeeded()
			await page.screenshot({ path: testInfo.outputPath(`grid-end-row-${name}.png`) })

			await grid.getByRole('gridcell', { name: /^IMG_0002/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			await expect(card).toContainText('End of Alps. 0 of 2 decided.')
			await expect(card.getByRole('button')).toHaveText(['Next folder: Trip ›', 'Back to the grid'])
			await page.screenshot({ path: testInfo.outputPath(`loupe-end-card-${name}.png`) })

			await page.keyboard.press('ArrowRight')
			await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
			await expect(card).toBeHidden()
			await page.keyboard.press('ArrowRight')
			await expect(card).toContainText('End of the library.')
			await expect(card.getByRole('button')).toHaveText(['Back to the grid'])

			await page.keyboard.press('Alt+ArrowUp')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await expect(card).toBeHidden()
			await page.keyboard.press('Escape')
			await expect(loupe).toBeHidden()

			await page.keyboard.press('Alt+ArrowDown')
			await expect(grid.getByRole('gridcell')).toHaveCount(1)
			await expect(endRow).toHaveCount(0)
			expect(consoleErrors.filter((text) => text.includes('Could not focus'))).toEqual([])
			const tripPuts = positionPuts.filter((put) => put.path === `/${ROOT}/Trip`)
			expect(tripPuts.length).toBeGreaterThan(0)
			expect(tripPuts.every((put) => put.fileId === null || fileIds.Trip!.includes(put.fileId))).toBe(true)
		})
	})
}
