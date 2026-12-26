// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload } from './files.ts'
import { deleteUser, logIn, occ } from './server.ts'

/** The container has no GPU, so Chromium draws WebGL2 in software. */
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

const BRIGHT = Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:HasSettings="True" crs:Exposure2012="+1.50"/></rdf:RDF></x:xmpmeta>')
const SIZES = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `cover-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, 'Library', user.username)
	await createFolder(page, 'Library/Photos', user.username)
	await createFolder(page, 'Library/Raws', user.username)
	await upload(page, 'Library/Photos/IMG_0001.jpg', JPEG, user.username)
	await upload(page, 'Library/Photos/IMG_0002.jpg', JPEG, user.username)
	await upload(page, 'Library/Raws/IMG_0003.NEF', RAW, user.username)
	await putSettings(page, { libraryRoots: ['/Library'] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** The folder's row on the *Folders* screen, once it is listed. */
async function row(page: Page, name: string): Promise<Locator> {
	const article = page.locator('.folders-screen').getByRole('article', { name })
	await expect(article).toBeVisible()
	return article
}

/** Expects the row's cover to show loaded thumbnails, not the folder icon. */
async function expectLoadedCover(article: Locator) {
	const image = article.locator('.folder-cover img').first()
	await expect(image).toBeVisible()
	await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
	await expect(article.locator('.folder-cover__icon')).toHaveCount(0)
}

// spec: FOLDERS-007.18, FOLDERS-005.18
test('shows the cover thumbnails of a folder, a RAW-only one by its embedded JPEG', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await page.emulateMedia({ colorScheme: 'dark' })
	await page.goto('/index.php/apps/honeycomb/')

	await expectLoadedCover(await row(page, 'Photos'))
	await expectLoadedCover(await row(page, 'Raws'))
})

// spec: EDIT-007.2, FOLDERS-005.35
test('shows the edit on the cover of a folder, without the mark', async ({ page }) => {
	await upload(page, 'Library/Photos/IMG_0001.jpg.xmp', BRIGHT, user.username)
	const cached = page.waitForResponse((response) => response.url().endsWith('/api/v1/xmp-cache') && response.request().method() === 'PUT' && response.ok())
	await cullFolder(page, 'Library/Photos')
	await cached
	await page.goto('/index.php/apps/honeycomb/')
	const article = await row(page, 'Photos')

	const thumb = article.locator('.folder-cover .edited-thumb')
	await expect(thumb).toHaveAttribute('data-settled', 'true')
	await expect(article.getByRole('img', { name: 'Edited' })).toHaveCount(0)
	for (const size of SIZES) {
		await page.setViewportSize(size)
		await expect(thumb).toHaveAttribute('data-settled', 'true')
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth), `no sideways scroll at ${size.width}`).toBe(true)
		expect(await page.evaluate(() => [...document.querySelectorAll('.folders-screen *')].filter((each) => each.getBoundingClientRect().right > innerWidth + 0.5).length), `nothing past the viewport at ${size.width}`).toBe(0)
		const cover = (await article.locator('.folder-cover').boundingBox())!
		const picture = (await thumb.locator('img').boundingBox())!
		expect(picture.x + picture.width).toBeLessThanOrEqual(cover.x + cover.width + 0.5)
		expect(picture.height).toBeGreaterThan(cover.height - 1)
	}
	await page.screenshot({ path: test.info().outputPath('edited-cover.png'), animations: 'disabled' })
	await page.setViewportSize({ width: 390, height: 844 })
	await expect(thumb).toHaveAttribute('data-settled', 'true')
	await page.screenshot({ path: test.info().outputPath('edited-cover-phone.png'), animations: 'disabled' })
})
