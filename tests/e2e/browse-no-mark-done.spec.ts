// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { endCardButtons, switchToCull } from './end-card.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const ROOT = 'Library'
const PHOTOS: Record<string, number> = { Alps: 2, Trip: 1 }
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1194, height: 834 }, isMobile: true, hasTouch: true },
	'phone-390': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
	'phone-360': { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `view-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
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
})

// SQLite refuses the deletion while a request of the page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Opens Browse on Alps. */
async function openBrowse(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: 'More for Trip' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
}

/** Opens the last photo's end card from the grid. */
async function openEndCard(page: Page) {
	await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0002/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('ArrowRight')
	const card = loupe.locator('.loupe-end-card')
	await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
	return { loupe, card }
}

/** Asserts that the page does not scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
	const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
	expect(scroll).toBeLessThanOrEqual(client)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: FOLDERS-008.35
		test('offers no Mark done in Browse, on the end row, the end card or by Alt+Shift+Down', async ({ page }) => {
			const marks: string[] = []
			page.on('request', (request) => {
				if (request.method() === 'PUT' && request.url().includes('/done')) {
					marks.push(request.url())
				}
			})
			await openBrowse(page)
			const endRow = page.locator('.grid-end-row')
			await expect(endRow).toContainText('End of Alps')
			await expect(endRow.getByRole('button', { name: /^Next folder: Trip ›/ })).toBeVisible()
			await expect(page.getByRole('button', { name: /Mark done/ })).toHaveCount(0)
			await expect(page.getByRole('button', { name: /Mark folder done/ })).toHaveCount(0)
			await expectNoSidewaysScroll(page)

			await page.keyboard.press('Alt+Shift+ArrowDown')
			await expect(page.locator('.grid-end-row')).toContainText('End of Alps')

			const { loupe, card } = await openEndCard(page)
			expect(await endCardButtons(card)).not.toContainEqual(expect.stringMatching(/Mark done/))
			expect(await endCardButtons(card)).toContain('Next folder Trip')
			await expectNoSidewaysScroll(page)
			await page.keyboard.press('Alt+Shift+ArrowDown')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			expect(marks).toEqual([])
		})

		// spec: FOLDERS-008.35
		test('still offers Mark done in Cull on the end row and the end card', async ({ page }) => {
			await openBrowse(page)
			await switchToCull(page)
			await expect(page.locator('.grid-end-row').getByRole('button', { name: 'Mark done', exact: true })).toBeVisible()
			const { card } = await openEndCard(page)
			expect(await endCardButtons(card)).toEqual(['Mark done and open next ›', 'Mark done', 'Back to the last photo', 'Next folder Trip'])
			await expectNoSidewaysScroll(page)
		})
	})
}
