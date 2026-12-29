// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'
import { switchView } from './view-switch.ts'

const FOLDER = 'Alps'
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1280, height: 800 } },
	phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `retry-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, FOLDER, user.username)
	await upload(page, `${FOLDER}/IMG_0001.jpg`, JPEG, user.username)
	await putSettings(page, { libraryRoots: [`/${FOLDER}`] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Opens the folder in the Cull view and its loupe on the one photo. */
async function openCullLoupe(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	await switchView(page, 'Cull')
	await grid.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
	return loupe
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-003.32
		test('saves a flag not saved by Try again on the end card', async ({ page }, testInfo) => {
			const loupe = await openCullLoupe(page)
			let saves = 0
			await page.route('**/apps/honeycomb/api/v1/flags', (route) => {
				if (route.request().method() !== 'PUT') {
					return route.fallback()
				}
				saves += 1
				return saves === 1 ? route.fulfill({ status: 500, body: '{}', contentType: 'application/json' }) : route.fallback()
			})

			await page.keyboard.press('x')
			await expect(page.getByRole('alert').filter({ hasText: 'Could not save the flag of 1 photo' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			const line = card.locator('.end-card-summary__point')
			await expect(line).toHaveText('Last change not saved')
			await expect(card.locator('.flag-split')).toContainText('0 rejected')
			const primary = card.locator('.end-card-actions__primary')
			const before = await primary.boundingBox()
			if (name === 'phone') {
				await expectTouchTargets(card, 'end card with Try again on a phone')
			}
			await page.screenshot({ path: testInfo.outputPath(`end-card-retry-${name}.png`), animations: 'disabled' })

			await card.getByRole('button', { name: 'Try again' }).click()

			await expect(line).toHaveText('All 1 photo shown · all saved')
			await expect(card.locator('.flag-split')).toContainText('1 rejected')
			await expect(card).toBeFocused()
			expect(await primary.boundingBox()).toEqual(before)
			expect(saves).toBe(2)
		})
	})
}
