// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, pickLabel, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const ORIGINAL = 'Library/01-city-a/IMG_3107.jpg'
const CHANGED = 'Library/01-city-a/IMG_3190.jpg'
const SELECTION = 'Library/selektion-trip-a-2010'
const COPY = `${SELECTION}/016-IMG_3107.jpg`
const KEPT = `${SELECTION}/022-IMG_3190.jpg`
const PHONE = { width: 427, height: 952 }
const IPAD_LANDSCAPE = { width: 1180, height: 820 }
const TAG = 'Selektion/trip-a-2010'

/** An original with an identical copy and its sidecar, and a second original whose identical copy must stay once it changes. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[ORIGINAL, readFileSync(`${FIXTURES}/lightroom-original.jpg`)],
	[CHANGED, JPEG],
	[COPY, readFileSync(`${FIXTURES}/lightroom-original.jpg`)],
	[`${COPY}.xmp`, pickLabel(1)],
	[KEPT, JPEG],
]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `seltrash-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const folder of ['Library', 'Library/01-city-a', SELECTION]) {
		await createFolder(page, folder, user.username)
	}
	for (const [path, content] of FILES) {
		await upload(page, path, content, user.username)
	}
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

async function screenshots(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.waitForFunction(() => [...document.images].every((image) => image.complete))
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-trash-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

const TRASHBIN = () => `/remote.php/dav/trashbin/${user.username}`

/** The trash bin URL of each of the user's files deleted from a path, by that path. */
async function trashed(page: Page): Promise<Map<string, string>> {
	const response = await page.request.fetch(`${TRASHBIN()}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	const entries = [...(await response.text()).matchAll(/<d:href>([^<]+)<\/d:href>(?:(?!<\/d:response>).)*?<nc:trashbin-original-location>([^<]+)<\/nc:trashbin-original-location>/gs)]
	return new Map(entries.map(([, href, location]) => [location!, href!]))
}

/** The text of the user's file at `path`, null when there is none. */
async function textOf(page: Page, path: string): Promise<string | null> {
	const response = await page.request.get(`/remote.php/dav/files/${user.username}/${path}`, { headers: await apiHeaders(page) })
	return response.ok() ? response.text() : null
}

async function scannedAndTagged(page: Page, step2: 'locked' | 'protected' = 'locked', afterScan?: (page: Page) => Promise<void>): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await afterScan?.(page)
	if (step2 === 'locked') {
		await expect(page.locator('[data-step-trash]')).toBeDisabled()
	}
	await page.locator('[data-step-tag]').click()
	await page.getByRole('dialog').getByRole('button', { name: 'Tag 2 photos' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 2 photos')
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toContain(TAG)
}

async function trashStep(page: Page, testInfo: TestInfo, size: string, afterScan?: (page: Page) => Promise<void>): Promise<void> {
	await scannedAndTagged(page, 'locked', afterScan)
	// The second original changes after the scan: its copy must stay.
	await upload(page, CHANGED, withCaptureTime(JPEG, '2011:01:01 10:00:00'), user.username)
	await expect(page.locator('[data-step-trash]')).toBeEnabled()
	await expect(page.locator('[data-step-trash]')).toHaveText('2 · Trash 2 copies')
	await screenshots(page, testInfo, `${size}-unlocked`)

	await page.locator('[data-step-trash]').click()
	const dialog = page.getByRole('dialog', { name: 'Move 2 copies to trash?' })
	await expect(dialog).toBeVisible()
	await expect(dialog).toContainText('identical copies')
	await expect(dialog).toContainText('Each original is checked again just before its copy moves')
	await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
	await screenshots(page, testInfo, `${size}-confirm`)
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	expect(await exists(page, COPY, user.username)).toBe(true)

	await page.locator('[data-step-trash]').click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 2 copies to trash' }).click()
	await expect(page.locator('[data-trash-run]')).toContainText('Moved 1 photo to trash · kept 1 copy: their original changed since the scan')
	await expect(page.getByText('Moved 1 photo to trash · kept 1 copy').last()).toBeVisible()
	await screenshots(page, testInfo, `${size}-result`)

	expect(await exists(page, COPY, user.username)).toBe(false)
	expect(await exists(page, `${COPY}.xmp`, user.username)).toBe(false)
	expect(await exists(page, KEPT, user.username)).toBe(true)
	expect(await exists(page, ORIGINAL, user.username)).toBe(true)
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toContain(TAG)
	const bin = await trashed(page)
	expect([...bin.keys()].sort()).toEqual([COPY, `${COPY}.xmp`])

	const restored = await page.request.fetch(bin.get(COPY)!, { method: 'MOVE', headers: { ...(await apiHeaders(page)), Destination: `${TRASHBIN()}/restore/${randomUUID()}` } })
	expect(restored.status(), await restored.text()).toBe(201)
	expect(await exists(page, COPY, user.username)).toBe(true)
}

// spec: SELFOLDERS-005.1, SELFOLDERS-005.3, SELFOLDERS-005.4, SELFOLDERS-005.5, SELFOLDERS-005.11
test('moves the verified copy to the trash bin, keeps the copy of a changed original and the copy can be restored, on a desktop', async ({ page }, testInfo) => {
	await trashStep(page, testInfo, 'desktop')
	expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true })

	// spec: SELFOLDERS-005.3, SELFOLDERS-005.4, SELFOLDERS-005.5
	test('confirms in a bottom sheet and moves the verified copy only', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE)
		await trashStep(page, testInfo, 'phone')
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
	})
})

/** The iPad landscape split: the folder list left at 38 %, the open folder's pairs right in three columns, touch-sized rows. */
async function tabletSplit(page: Page): Promise<void> {
	await page.locator('.folder-list__open').filter({ hasText: 'selektion-trip-a-2010' }).tap()
	const open = page.locator('.folder-list__open[aria-current="true"]')
	await expect(open).toContainText('selektion-trip-a-2010')
	await expect(page.locator('.folder-detail [data-copy]')).toHaveCount(2)
	const split = (await page.locator('.selection-folders__split').boundingBox())!
	const list = (await page.locator('.selection-folders__list').boundingBox())!
	const detail = (await page.locator('.selection-folders__detail').boundingBox())!
	expect(list.width / split.width).toBeCloseTo(0.38, 2)
	expect(detail.x).toBeGreaterThanOrEqual(list.x + list.width)
	expect(Math.abs(detail.y - list.y)).toBeLessThan(1)
	expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44)
	expect(await page.locator('.folder-detail__pairs').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(3)
	await expect(page.locator('[data-step-tag]')).toBeVisible()
}

test.describe('on an iPad in landscape', () => {
	test.use({ hasTouch: true })

	// spec: SELFOLDERS-001.9
	test('shows the folder list beside the pairs and runs Scan, Tag originals and Trash copies', async ({ page }, testInfo) => {
		await page.setViewportSize(IPAD_LANDSCAPE)
		await trashStep(page, testInfo, 'ipad', tabletSplit)
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
	})
})

// spec: SELFOLDERS-001.7, SELFOLDERS-005.10
test('shows the admin\'s switch in place of step 2 while the originals are protected', async ({ page }, testInfo) => {
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	try {
		await scannedAndTagged(page, 'protected')
		await expect(page.locator('[data-step-protected]')).toHaveText('Moving and removing is switched off by your admin')
		await expect(page.locator('[data-step-trash]')).toHaveCount(0)
		await screenshots(page, testInfo, 'protected')
		const refused = await page.request.post('/index.php/apps/honeycomb/api/v1/selection-folders/trash', { headers: await apiHeaders(page), data: { pairs: [{ copy: [{ fileId: 1, etag: 'e' }], original: { fileId: 2, etag: 'e' } }] } })
		expect(refused.status()).toBe(403)
		expect(await exists(page, COPY, user.username)).toBe(true)
	} finally {
		occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	}
})
