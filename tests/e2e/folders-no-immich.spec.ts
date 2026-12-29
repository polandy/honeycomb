// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { putSettings } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { ALICE } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const ROOT = '/Library'
const SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } } as const

withoutSampleFiles()

test.describe('the Nextcloud source\'s Folders page with an Immich connection', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	// A user per test: the folders it creates go with the user, so a repeat starts empty.
	test.beforeEach(async ({ page }) => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await resetStub()
		await logIn(page, ALICE)
	})

	test.afterEach(async ({ page }) => {
		await deleteUser(ALICE.username, page)
	})

	// spec: IMMICH-005.6, IMMICH-005.19
	test('shows one real folder row and no Immich heading, album or albums-done line', async ({ page }, testInfo) => {
		await page.goto('/index.php/apps/honeycomb/')
		await createFolder(page, 'Library', ALICE.username)
		await createFolder(page, 'Library/Holiday', ALICE.username)
		await upload(page, 'Library/Holiday/IMG_0001.jpg', JPEG, ALICE.username)
		await putSettings(page, { libraryRoots: [ROOT] })
		const home = page.locator('.folders-home')

		for (const [name, size] of Object.entries(SIZES)) {
			await page.setViewportSize(size)
			await page.reload()

			// The row first: the absence checks below are only worth something on a loaded list.
			await expect(home.getByRole('article', { name: 'Holiday', exact: true })).toContainText(/1 photo\s*1 undecided/)
			await expect(home.getByRole('article')).toHaveCount(1)
			await expect(home.getByRole('button', { name: /^Mark done:/ })).toHaveAccessibleName('Mark done: Holiday')
			await expect(home.getByText('Family phones')).toHaveCount(0)
			await expect(home.getByText('Immich albums done')).toHaveCount(0)
			await page.screenshot({ path: testInfo.outputPath(`folders-no-immich-${name}.png`) })
		}
	})
})
