// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { compareMeasured, cullFolder, putSettings, resetViewState, sidecarCached } from './cull.ts'
import { scanAndHash, showGroups } from './duplicates.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const DUPLICATES = '/index.php/apps/honeycomb/duplicates'
const PHONE = { width: 360, height: 740 }
/** The sizes every touched view is held against, from the smallest phone to the desktop. */
const SIZES = [PHONE, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }]

test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true, viewport: { width: 1194, height: 834 }, launchOptions: SOFTWARE_WEBGL })
withoutSampleFiles()

const BRIGHT = Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:HasSettings="True" crs:Exposure2012="+1.50"/></rdf:RDF></x:xmpmeta>')

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `thumbs-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, 'Photos', user.username)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Puts the edited photo and its sidecar into `folder`. */
async function editedPhoto(page: Page, folder: string) {
	await createFolder(page, folder, user.username)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'), user.username)
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, BRIGHT, user.username)
}

/** Culls `folder`: listing it reads its sidecars into the XMP cache, which the views outside it read. */
async function cullCached(page: Page, folder: string, subfolders?: boolean) {
	const cached = sidecarCached(page)
	await cullFolder(page, folder, subfolders)
	await cached
}

/** Rejects the edited photo, so the library's rejects review lists it. */
async function reject(page: Page) {
	const headers = await apiHeaders(page)
	const listing = await page.request.get(`${API}/entries`, { params: { path: '/Photos/A' }, headers })
	const { entries } = await listing.json() as { entries: { fileId: number, path: string }[] }
	const fileId = entries.find(({ path }) => path.endsWith('IMG_0001.jpg'))!.fileId
	const saved = await page.request.put(`${API}/flags`, { data: { flags: [{ fileId, flag: 'rejected', keepRaw: false }] }, headers })
	expect(saved.status()).toBe(200)
}

/** The thumbnail of `scope` carries the render of its edit and the mark. */
async function expectEdited(scope: Locator) {
	await expect(scope.locator('.edited-thumb')).toHaveAttribute('data-settled', 'true')
	await expect(scope.locator('.edited-thumb')).toHaveAttribute('data-edit-key', /.+/)
	await expect(scope.getByRole('img', { name: 'Edited' })).toBeVisible()
}

/** No size scrolls sideways or has a control too small for a finger; `laidOut` waits for a layout made by script. */
async function holds(page: Page, scope: Locator, testInfo: TestInfo, name: string, laidOut?: () => Promise<void>) {
	for (const size of SIZES) {
		await page.setViewportSize(size)
		await laidOut?.()
		await expectEdited(scope)
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth), `no sideways scroll at ${size.width}`).toBe(true)
		await page.screenshot({ path: testInfo.outputPath(`${name}-${size.width}.png`), animations: 'disabled' })
	}
}

// spec: EDIT-007.2, SERIES-001.27
test('shows the edit and the mark in Browse and the series compare', async ({ page }, testInfo) => {
	await editedPhoto(page, 'Photos/A')
	await upload(page, 'Photos/A/IMG_0002.jpg', withCaptureTime(JPEG, '2026:11:10 10:00:01'), user.username)
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await cullCached(page, 'Photos/A')

	const tile = page.getByRole('gridcell', { name: /^IMG_0001, / })
	await expectEdited(tile)

	await page.keyboard.press('n')
	const compare = page.getByRole('dialog', { name: 'Compare series 1 of 1' })
	const card = compare.locator('.series-compare__card').first()
	await expectEdited(card)
	await compareMeasured(compare)
	const before = await card.locator('.series-compare__image').boundingBox()
	await holds(page, card, testInfo, 'series', () => compareMeasured(compare))
	await page.setViewportSize({ width: 1194, height: 834 })
	await compareMeasured(compare)
	expect(await card.locator('.series-compare__image').boundingBox()).toEqual(before)
	expect(await touchTargetFaults(card)).toEqual([])
})

// spec: EDIT-007.2
test('shows the edit and the mark in Duplicates', async ({ page }, testInfo) => {
	await editedPhoto(page, 'Photos/A')
	await editedPhoto(page, 'Photos/B')
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await cullCached(page, 'Photos', true)

	await page.goto(DUPLICATES)
	await scanAndHash(page, 'Scan again')
	await page.goto(DUPLICATES)
	await showGroups(page)
	const row = page.locator('[data-duplicate-group]')
	await expectEdited(row)
	await row.locator('[data-duplicate-open]').tap()
	const copy = page.locator('[data-duplicate-copy]').first()
	await expectEdited(copy)
	await expect(page.locator('[data-duplicate-copy]').getByRole('img', { name: 'Edited' }), 'both copies carry the mark').toHaveCount(2)
	// The narrow layouts show the opened group in place of the list, so the sizes are held on a copy.
	await holds(page, copy, testInfo, 'duplicates')
})

// spec: EDIT-007.2
test('shows the edit and the mark in the rejects review', async ({ page }, testInfo) => {
	await editedPhoto(page, 'Photos/A')
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await cullCached(page, 'Photos/A')

	await reject(page)
	await page.goto('/index.php/apps/honeycomb/')
	await page.locator('.folders-screen').getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	const rejected = dialog.getByRole('button', { name: 'IMG_0001.jpg, edited' })
	await expectEdited(rejected)
	await expect(dialog.getByRole('img', { name: 'Edited' })).toHaveCount(1)
	await holds(page, rejected, testInfo, 'rejects')
})
