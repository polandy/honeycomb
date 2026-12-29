// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, tile } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

/** The stub's own album holds its 12 newest uploads, the shared one none until the control route puts one in. */
const OWN_ALBUM = 'Favourites 2026'
const SHARED_ALBUM = 'Family summer'

withoutSampleFiles()

test.describe('the albums of an Immich connection', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeAll(() => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
	})

	test.afterAll(async () => {
		await deleteUser(ALICE.username)
	})

	test.beforeEach(async ({ page }) => {
		await resetStub()
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	// spec: IMMICH-005.4, IMMICH-005.8, IMMICH-005.10, IMMICH-005.29
	test('lists the library first, then each album with its count, undecided count and newest day, a shared one marked', async ({ page }, testInfo) => {
		await openFamily(page)
		const navigation = page.getByRole('navigation', { name: 'honeycomb navigation' })
		const rows = navigation.getByRole('button', { name: /^(Library|Favourites 2026|Family summer)/ })

		await expect(rows).toHaveText([/^Library\s*All phone uploads$/, /^Favourites 2026\s*12 photos · 12 undecided · Nov 18, 2026$/, /^Family summer\s*Shared\s*Empty$/])
		await expect(rows.first()).toHaveAttribute('aria-pressed', 'true')
		await navigation.screenshot({ path: testInfo.outputPath('album-list.png'), animations: 'disabled' })
	})

	// spec: IMMICH-005.21, IMMICH-005.24, IMMICH-005.33
	test('opens an album as a cull over its whole time, an empty one with its own line, and goes back to the library', async ({ page }, testInfo) => {
		const main = await openFamily(page)
		const navigation = page.getByRole('navigation', { name: 'honeycomb navigation' })

		await navigation.getByRole('button', { name: new RegExp(`^${OWN_ALBUM}`) }).click()
		await expect(main).toContainText('12 of 12 photos')
		await expect(tile(page, 12)).toBeVisible()
		await expect(tile(page, 13)).toHaveCount(0)
		await expect(navigation.getByRole('button', { name: new RegExp(`^${OWN_ALBUM}`) })).toHaveAttribute('aria-pressed', 'true')
		await page.screenshot({ path: testInfo.outputPath('album-open.png'), animations: 'disabled' })

		await navigation.getByRole('button', { name: new RegExp(`^${SHARED_ALBUM}`) }).click()
		await expect(main).toContainText('This album has no photos yet.')
		await expect(main.locator('.immich-screen__empty').getByRole('button', { name: 'Clear filters' })).toHaveCount(0)

		await navigation.getByRole('button', { name: /^Library/ }).click()
		await expect(main).toContainText('3,660 of 3,660 photos')
	})
})
