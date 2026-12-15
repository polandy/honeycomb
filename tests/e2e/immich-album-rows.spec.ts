// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'
import { ALICE } from './immich-grid.ts'
import { resetStub, setStubError } from './immich-stub.ts'
import { logIn, occ, sql } from './server.ts'

const ROOT = '/Library'
const OWN_ALBUM = 'Favourites 2026'
const SHARED_ALBUM = 'Family summer'
const PHONE = { width: 390, height: 844 }
const TABLET = { width: 820, height: 1180 }
const DESKTOP = { width: 1280, height: 900 }

/** Opens *Folders* of Alice below a library without folders and answers the Family phones connection's block. */
async function openFolders(page: Page) {
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: [], nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.reload()
	const roots = page.locator('.immich-roots__connection').filter({ has: page.getByRole('heading', { name: 'Family phones' }) })
	await expect(roots).toBeVisible()
	return roots
}

test.describe('the albums of an Immich connection in Folders', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeAll(() => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
	})

	test.afterAll(() => {
		occ(['user:delete', ALICE.username])
	})

	test.beforeEach(async ({ page }) => {
		await resetStub()
		sql('DELETE FROM *PREFIX*honeycomb_album_done')
		await logIn(page, ALICE)
	})

	test.afterEach(async ({ page }) => {
		await putSettings(page, E2E_SETTINGS)
	})

	// spec: IMMICH-005.6, IMMICH-005.8, IMMICH-005.29
	test('shows the library first, then each album with its numbers and Shared, at desktop, tablet and phone width', async ({ page }, testInfo) => {
		for (const [name, size] of [['desktop', DESKTOP], ['tablet', TABLET], ['phone', PHONE]] as const) {
			await page.setViewportSize(size)
			const roots = await openFolders(page)
			const rows = roots.getByRole('article')

			await expect(rows.nth(0)).toContainText('Library')
			await expect(rows.nth(0).locator('.folder-row__split')).toBeVisible()
			await expect(rows.nth(0).locator('.folder-row__counts')).toContainText('undecided')
			await expect(roots.getByRole('heading')).toHaveCount(1)
			await expect(roots).not.toContainText('Immich')
			await expect(rows.nth(1)).toContainText(OWN_ALBUM)
			await expect(rows.nth(1)).toContainText('12 photos')
			await expect(rows.nth(1)).toContainText('12 undecided')
			await expect(rows.nth(1).locator('.folder-row__split')).toBeVisible()
			const cover = rows.nth(1).locator('.folder-cover img')
			await expect(cover).toBeVisible()
			expect(await cover.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true)
			await expect(rows.nth(2).locator('.folder-cover img')).toHaveCount(0)
			const body = await page.locator('.folders-screen__body').evaluate((element) => ({ left: element.getBoundingClientRect().left, padding: parseFloat(getComputedStyle(element).paddingLeft) }))
			expect((await rows.nth(0).boundingBox())!.x).toBeCloseTo(body.left + body.padding, 0)
			expect((await rows.nth(1).boundingBox())!.x).toBeCloseTo(body.left + body.padding, 0)
			await expect(rows.nth(2)).toContainText(SHARED_ALBUM)
			await expect(rows.nth(2)).toContainText('Shared')
			// A row counts when it comes into view; on a phone it stands at the fold.
			await rows.nth(2).scrollIntoViewIfNeeded()
			await expect(rows.nth(2)).toContainText('Empty')
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
			await roots.screenshot({ path: testInfo.outputPath(`album-rows-${name}.png`), animations: 'disabled' })
		}
	})

	// spec: IMMICH-005.12, IMMICH-005.14, IMMICH-005.16, IMMICH-005.19
	test('marks an album done with Undo, keeps it after a reload and counts it apart from the folder share', async ({ page }, testInfo) => {
		await page.setViewportSize(DESKTOP)
		const roots = await openFolders(page)
		const album = roots.getByRole('article', { name: OWN_ALBUM })
		const line = page.locator('.folders-progress__albums')
		await expect(line).toContainText('Immich albums done: 0 of 2')

		await album.getByRole('button', { name: `Mark done: ${OWN_ALBUM}` }).click()
		await expect(page.getByText(`Marked ${OWN_ALBUM} done`)).toBeVisible()
		await expect(album.getByRole('button', { name: `Reopen ${OWN_ALBUM}` })).toBeVisible()
		await expect(line).toContainText('Immich albums done: 1 of 2')
		await album.screenshot({ path: testInfo.outputPath('album-done.png'), animations: 'disabled' })

		await page.reload()
		await expect(roots.getByRole('article', { name: OWN_ALBUM }).getByRole('button', { name: `Reopen ${OWN_ALBUM}` })).toBeVisible()

		await roots.getByRole('article', { name: OWN_ALBUM }).getByRole('button', { name: `Reopen ${OWN_ALBUM}` }).click()
		await expect(page.getByText(`Reopened ${OWN_ALBUM}`)).toBeVisible()
		await page.getByRole('button', { name: 'Undo' }).click()
		await expect(roots.getByRole('article', { name: OWN_ALBUM }).getByRole('button', { name: `Reopen ${OWN_ALBUM}` })).toBeVisible()
		await expect(line).toContainText('Immich albums done: 1 of 2')
	})

	// spec: IMMICH-005.39
	test('shows Could not count for an album whose numbers fail and counts again on Try again', async ({ page }) => {
		await page.setViewportSize(DESKTOP)
		await page.route('**/api/v1/immich/family/albums/*/summary', (route) => route.fulfill({ status: 502, json: { error: 'unreachable' } }))
		const roots = await openFolders(page)
		const album = roots.getByRole('article', { name: OWN_ALBUM })
		await expect(album).toContainText('Could not count')
		await expect(album.getByRole('button', { name: `Mark done: ${OWN_ALBUM}` })).toHaveCount(0)

		await page.unroute('**/api/v1/immich/family/albums/*/summary')
		await album.getByRole('button', { name: 'Try again' }).click()
		await expect(album).toContainText('12 photos')
		await expect(album.getByRole('button', { name: `Mark done: ${OWN_ALBUM}` })).toBeVisible()
	})

	// spec: IMMICH-005.43
	test('shows an unreachable connection as its state with Try again and keeps the stored done status', async ({ page }) => {
		await page.setViewportSize(DESKTOP)
		const roots = await openFolders(page)
		await roots.getByRole('article', { name: OWN_ALBUM }).getByRole('button', { name: `Mark done: ${OWN_ALBUM}` }).click()
		await expect(roots.getByRole('button', { name: `Reopen ${OWN_ALBUM}` })).toBeVisible()

		await setStubError('5xx')
		await page.reload()
		await expect(roots.getByRole('alert')).toContainText('Albums can’t be listed')
		await expect(roots.getByRole('article', { name: 'Library' })).toBeVisible()
		await expect(roots.getByRole('button', { name: `Reopen ${OWN_ALBUM}` })).toHaveCount(0)

		await setStubError(null)
		await roots.getByRole('button', { name: 'Try again' }).click()
		await expect(roots.getByRole('button', { name: `Reopen ${OWN_ALBUM}` })).toBeVisible()
	})
})
