// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'
import { ALICE } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { logIn, occ } from './server.ts'

const ROOT = '/Library'
const SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } } as const

test.describe('the Nextcloud source\'s Folders page with an Immich connection', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeAll(() => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
	})

	test.afterAll(() => {
		occ(['user:delete', ALICE.username])
	})

	test.beforeEach(async ({ page }) => {
		await resetStub()
		await logIn(page, ALICE)
	})

	test.afterEach(async ({ page }) => {
		await putSettings(page, E2E_SETTINGS)
	})

	for (const [name, size] of Object.entries(SIZES)) {
		// spec: IMMICH-005.6, IMMICH-005.19
		test(`shows no Immich heading, album or albums-done line at ${name} width`, async ({ page }, testInfo) => {
			await page.setViewportSize(size)
			await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: [], nextCursor: null, withoutPhotos: 0, scanning: null } }))
			await page.goto('/index.php/apps/honeycomb/')
			await putSettings(page, { libraryRoots: [ROOT] })
			await page.reload()

			await expect(page.locator('.folders-home')).toBeVisible()
			await expect(page.locator('.folders-home').getByText('Family phones')).toHaveCount(0)
			await expect(page.locator('.folders-home').getByText('Immich albums done')).toHaveCount(0)
			await expect(page.locator('.folders-home').getByRole('button', { name: 'Mark done' })).toHaveCount(0)
			await page.screenshot({ path: testInfo.outputPath(`folders-no-immich-${name}.png`) })
		})
	}
})
