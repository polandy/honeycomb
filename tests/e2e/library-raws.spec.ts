// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, folderIdOf, JPEG, RAW, upload } from './files.ts'
import { rejectsRunEnded } from './run-ends.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = 'Library'
const TRIP = `${ROOT}/Trip`
const PHONE = `${ROOT}/Phone`
/** Three pairs, the second marked Keep RAW, and a RAW-only picture. */
const TRIP_FILES = ['IMG_1.jpg', 'IMG_1.cr3', 'IMG_2.jpg', 'IMG_2.cr3', 'IMG_3.jpg', 'IMG_3.cr3', 'IMG_4.cr3'].map((name) => `${TRIP}/${name}`)
const PHONE_FILES = ['P_1.jpg', 'P_2.jpg'].map((name) => `${PHONE}/${name}`)
const VIEWPORTS = [{ name: 'phone', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1180 }, { name: 'desktop', width: 1440, height: 900 }]
const SCHEMES = ['light', 'dark'] as const

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `raws-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	occ(['user:delete', user.username])
})

/** Writes a done folder of three picked pairs (the second Keep RAW, the third unflagged) and a RAW-only picture, and a done folder of JPEGs only. */
async function doneLibrary(page: Page) {
	for (const folder of [ROOT, TRIP, PHONE]) {
		await createFolder(page, folder, user.username)
	}
	const ids = new Map<string, number>()
	for (const path of [...TRIP_FILES, ...PHONE_FILES]) {
		ids.set(path, await upload(page, path, path.endsWith('.cr3') ? RAW : JPEG, user.username))
	}
	const id = (name: string) => ids.get(name)!
	const picked = [`${TRIP}/IMG_1.jpg`, `${TRIP}/IMG_1.cr3`, `${TRIP}/IMG_4.cr3`, ...PHONE_FILES].map((path) => ({ fileId: id(path), flag: 'picked', keepRaw: false }))
	const kept = [`${TRIP}/IMG_2.jpg`, `${TRIP}/IMG_2.cr3`].map((path) => ({ fileId: id(path), flag: 'picked', keepRaw: true }))
	const headers = await apiHeaders(page)
	expect((await page.request.put(`${API}/flags`, { data: { flags: [...picked, ...kept] }, headers })).status()).toBe(200)
	for (const [folder, photos] of [[TRIP, 4], [PHONE, 2]] as const) {
		const marked = await page.request.put(`${API}/library/folders/${await folderIdOf(page, folder, user.username)}/done`, { data: { photos }, headers })
		expect(marked.status()).toBe(200)
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	await page.goto('/index.php/apps/honeycomb/')
}

/** The original locations of the user's trash bin entries. */
async function trashed(page: Page): Promise<string[]> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${user.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return [...(await trash.text()).matchAll(/<nc:trashbin-original-location>([^<]+)<\/nc:trashbin-original-location>/g)].map(([, path]) => path!).sort()
}

/** The *RAWs to decide* chip of the filter bar. */
const rawsChip = (page: Page) => page.locator('.folders-screen').getByRole('button', { name: /^RAWs to decide/ })

/** Every file of the library but `gone` is in place. */
async function expectInPlace(page: Page, gone: readonly string[]) {
	for (const path of [...TRIP_FILES, ...PHONE_FILES]) {
		expect(await exists(page, path, user.username), path).toBe(!gone.includes(path))
	}
}

// spec: FOLDERS-007.34, FOLDERS-007.35, DELETE-006.2, DELETE-006.8, DELETE-006.11, DELETE-006.13
test('removes only the RAWs of the pairs not kept, leaves every JPEG, RAW-only and Keep RAW photo, and restores them', async ({ page }) => {
	await doneLibrary(page)

	await expect(rawsChip(page)).toHaveText('RAWs to decide 1')
	await rawsChip(page).click()
	const trip = page.locator('.folders-screen').getByRole('article', { name: 'Trip' })
	await expect(trip).toContainText(/RAW 2 · /)
	await expect(page.locator('.folders-screen').getByRole('article', { name: 'Phone' })).toBeHidden()
	await trip.getByRole('button', { name: 'RAWs of Trip…' }).click()
	const dialog = page.getByRole('dialog', { name: 'RAWs of Trip' })
	await expect(dialog).toContainText('RAW will be removed (2)')
	await expect(dialog).toContainText('RAW stays (Keep RAW) (1)')
	await dialog.getByRole('button', { name: 'IMG_3.jpg' }).click()
	await expect(dialog).toContainText('RAW stays (Keep RAW) (2)')
	const ended = rejectsRunEnded(page)
	await dialog.getByRole('button', { name: 'Remove RAWs of 1 photo' }).click()
	await expect(dialog).toBeHidden()
	await ended

	expect(await trashed(page)).toEqual([`${TRIP}/IMG_1.cr3`])
	await expectInPlace(page, [`${TRIP}/IMG_1.cr3`])
	await expect(rawsChip(page)).toBeHidden()
	const strip = page.getByRole('button', { name: /^Moved 1 photo to trash\./ })
	await strip.click()
	const done = page.getByRole('dialog', { name: 'Moved to trash' })
	await done.getByRole('button', { name: 'Restore 1' }).click()
	const restored = page.getByRole('dialog', { name: 'Restored' })
	await restored.getByRole('button', { name: 'Close' }).click()
	await expectInPlace(page, [])
	expect(await trashed(page)).toEqual([])
	await expect(rawsChip(page)).toHaveText('RAWs to decide 1')
})

// spec: DELETE-006.3
test('shows no RAWs to decide while the originals are protected', async ({ page }) => {
	await doneLibrary(page)
	await expect(rawsChip(page)).toBeVisible()

	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	await page.reload()

	await expect(page.locator('.folders-screen').getByRole('button', { name: /^All/ })).toBeVisible()
	await expect(rawsChip(page)).toBeHidden()
})

// spec: DELETE-006.7, DELETE-006.8
test('screenshots of the chip, the review and the folder table', async ({ page }, testInfo) => {
	await doneLibrary(page)
	await expect(rawsChip(page)).toBeVisible()
	await rawsChip(page).click()
	for (const viewport of VIEWPORTS) {
		for (const scheme of SCHEMES) {
			await page.setViewportSize(viewport)
			await page.emulateMedia({ colorScheme: scheme })
			await expect(page.locator('.folders-screen').getByRole('article', { name: 'Trip' })).toBeVisible()
			await page.screenshot({ path: testInfo.outputPath(`raws-list-${viewport.width}-${scheme}.png`), animations: 'disabled' })
			await page.locator('.folders-screen').getByRole('button', { name: 'RAWs of Trip…' }).click()
			const review = page.getByRole('dialog', { name: 'RAWs of Trip' })
			await expect(review.getByRole('button', { name: 'IMG_1.jpg' })).toBeVisible()
			for (const image of await review.locator('img').all()) {
				await expect(image).toHaveJSProperty('complete', true)
				expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0)
			}
			await page.screenshot({ path: testInfo.outputPath(`raws-review-${viewport.width}-${scheme}.png`), animations: 'disabled' })
			await review.getByRole('button', { name: 'Cancel' }).click()
			await expect(review).toBeHidden()
		}
	}
	await page.locator('.folders-screen').getByRole('button', { name: 'Remove RAWs…' }).click()
	const flow = page.getByRole('dialog', { name: 'Remove RAWs' })
	await flow.getByRole('button', { name: 'Continue' }).click()
	await expect(flow).toContainText('Choose the folders')
	await page.screenshot({ path: testInfo.outputPath('raws-table-1440-dark.png'), animations: 'disabled' })
})
