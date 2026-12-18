// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const FIXTURES = 'tests/fixtures/selection-folders'
const fixture = (name: string) => readFileSync(`${FIXTURES}/${name}`)
const TRIP = 'Library/2020-05 Burst'
const ORIGINALS = `${TRIP}/Day 1`
const SELECTION = `${TRIP}/Selektion`

/** Two frames of one second without subseconds and two copies without a DocumentID, each with the visual hash it is stored with. */
const FILES: readonly (readonly [string, Buffer, string])[] = [
	[`${ORIGINALS}/IMG_0001.jpg`, fixture('burst-1.jpg'), '0000000000000001'],
	[`${ORIGINALS}/IMG_0002.jpg`, fixture('burst-2.jpg'), '00000000000001ff'],
	[`${SELECTION}/001-IMG_0001.jpg`, fixture('burst-copy-a.jpg'), '0000000000000000'],
	[`${SELECTION}/002-IMG_0003.jpg`, fixture('burst-copy-b.jpg'), '000000000000001f'],
]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

/** The file ids and etags of the user's folder, as the cull lists them. */
async function listed(page: Page, folder: string): Promise<{ fileId: number, etag: string }[]> {
	const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}` }, headers: await apiHeaders(page) })
	expect(listing.status(), await listing.text()).toBe(200)
	return (await listing.json() as { entries: { fileId: number, etag: string }[] }).entries
}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `seltie-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const folder of ['Library', TRIP, ORIGINALS, SELECTION]) {
		await createFolder(page, folder, user.username)
	}
	const hashes = []
	for (const [path, content, hash] of FILES) {
		const fileId = await upload(page, path, content, user.username)
		hashes.push({ fileId, hash })
	}
	const etags = new Map([...await listed(page, ORIGINALS), ...await listed(page, SELECTION)].map((entry) => [entry.fileId, entry.etag]))
	const save = await page.request.put(`${API}/visual-hashes`, {
		data: { hashes: hashes.map(({ fileId, hash }) => ({ fileId, etag: etags.get(fileId), method: 1, hash })) },
		headers: await apiHeaders(page),
	})
	expect(await save.json()).toEqual({ saved: hashes.map(({ fileId }) => fileId) })
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** A light and a dark screenshot of the page for the pull request. */
async function screenshots(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.waitForFunction(() => [...document.images].every((image) => image.complete))
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

// spec: SELFOLDERS-002.27
test('finds the original of a burst copy by its visual hash and leaves a copy between two frames without one', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await expect(page.locator('.scope-screen__row')).toHaveCount(1)
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await expect(page.locator('[data-totals]')).toContainText('1 re-encoded, 1 no original')

	await page.locator('.folder-list__open').filter({ hasText: 'Selektion' }).click()
	const detail = page.locator('.folder-detail')
	await expect(detail.locator('[data-copy]')).toHaveCount(2)
	const found = detail.locator('.pair-card').filter({ hasText: '001-IMG_0001' })
	await expect(found).toHaveAttribute('data-class', 're-encoded')
	await expect(found.locator('.pair-card__names')).toHaveText('001-IMG_0001 ↔ Day 1/IMG_0001')
	await expect(found.locator('.pair-card__note')).toHaveText('resaved · EXIF')
	const ambiguous = detail.locator('.pair-card').filter({ hasText: '002-IMG_0003' })
	await expect(ambiguous).toHaveAttribute('data-class', 'no-original')
	await expect(ambiguous.locator('.pair-card__chip')).toHaveText('No original')
	await expect(ambiguous.locator('.pair-card__names')).toHaveText('002-IMG_0003')
	await expect(ambiguous.locator('.pair-card__note')).toContainText('ambiguous match')
	await screenshots(page, testInfo, 'tie-break-desktop')
})
