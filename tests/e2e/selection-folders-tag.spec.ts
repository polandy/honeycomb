// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const fixture = (name: string) => readFileSync(`${FIXTURES}/${name}`)
const ORIGINAL = 'Library/01-city-a/IMG_3107.jpg'
const SELECTION = 'Library/selektion-trip-a-2010'
const EDITED = `${SELECTION}/019-IMG_3107.jpg`
const PHONE = { width: 427, height: 952 }
const TAG = 'Selektion/trip-a-2010'

/** The library of the test's user: an original, a selection folder with an identical, an edited and a lone copy. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[ORIGINAL, fixture('lightroom-original.jpg')],
	[`${SELECTION}/016-IMG_3107.jpg`, fixture('lightroom-original.jpg')],
	[EDITED, fixture('edited-one-pixel.jpg')],
	[`${SELECTION}/020-landscape.jpg`, JPEG],
]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `seltag-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folders = new Set(FILES.map(([path]) => path.slice(0, path.lastIndexOf('/'))))
	for (const folder of ['Library', ...folders]) {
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
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-tag-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

/** The ETag of the user's file at `path`. */
async function etagOf(page: Page, path: string): Promise<string> {
	const response = await page.request.fetch(`/remote.php/dav/files/${user.username}/${path}`, { method: 'PROPFIND', headers: await apiHeaders(page, { Depth: '0' }), data: '<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>' })
	const etag = /<d:getetag>&quot;(.+?)&quot;<\/d:getetag>/.exec(await response.text())?.[1]
	expect(etag).toBeDefined()
	return etag!
}

/** The text of the user's file at `path`, null when there is none. */
async function textOf(page: Page, path: string): Promise<string | null> {
	const response = await page.request.get(`/remote.php/dav/files/${user.username}/${path}`, { headers: await apiHeaders(page) })
	return response.ok() ? response.text() : null
}

async function scanned(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
}

async function tagAndRemove(page: Page, testInfo: TestInfo, size: string): Promise<void> {
	const before = await etagOf(page, ORIGINAL)
	await scanned(page)
	await expect(page.locator('[data-step-footer]')).toContainText('Step 2 unlocks when the tags are written.')
	await expect(page.locator('[data-step-trash]')).toBeDisabled()
	await screenshots(page, testInfo, `${size}-footer`)

	await page.locator('[data-step-tag]').click()
	await expect(page.getByRole('dialog', { name: 'Tag 3 photos?' })).toBeVisible()
	await screenshots(page, testInfo, `${size}-confirm`)
	await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
	expect(await exists(page, `${ORIGINAL}.xmp`, user.username)).toBe(false)

	await page.locator('[data-step-tag]').click()
	await page.getByRole('dialog').getByRole('button', { name: 'Tag 3 photos' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 3 photos')
	await screenshots(page, testInfo, `${size}-tagged`)

	const sidecar = await textOf(page, `${ORIGINAL}.xmp`)
	expect(sidecar).toContain(TAG)
	expect(sidecar).toContain('digiKam:TagsList')
	expect(sidecar).toContain('lr:hierarchicalSubject')
	expect(sidecar).toContain('Selektion|trip-a-2010')
	expect(sidecar).toContain('dc:subject')
	expect(sidecar).toContain('<rdf:li>trip-a-2010</rdf:li>')
	expect(await etagOf(page, ORIGINAL)).toBe(before)
	expect(await textOf(page, `${EDITED}.xmp`)).toContain('Derivative')
	expect(await exists(page, `${SELECTION}/016-IMG_3107.jpg.xmp`, user.username)).toBe(false)
	expect(await textOf(page, `${SELECTION}/020-landscape.jpg.xmp`)).toContain(TAG)

	await page.locator('.folder-list__open').first().click()
	await expect(page.locator('[data-tag-fixed]')).toHaveText('Remove these tags first to change the tag')
	await expect(page.locator('.folder-detail').getByRole('button', { name: 'Edit tag' })).toBeDisabled()

	await page.getByRole('button', { name: 'Remove these tags' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Removed the tags from 3 photos')
	expect(await textOf(page, `${ORIGINAL}.xmp`)).not.toContain(TAG)
	expect(await textOf(page, `${EDITED}.xmp`)).not.toContain('Derivative')
	await expect(page.locator('[data-tag-fixed]')).toHaveCount(0)
	await screenshots(page, testInfo, `${size}-removed`)
}

// spec: SELFOLDERS-004.1, SELFOLDERS-004.2, SELFOLDERS-004.3, SELFOLDERS-004.4, SELFOLDERS-004.5, SELFOLDERS-004.7, SELFOLDERS-004.8, SELFOLDERS-004.10
test('tags the originals in their sidecars and takes the tags off again on a desktop', async ({ page }, testInfo) => {
	await tagAndRemove(page, testInfo, 'desktop')
	expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true })

	// spec: SELFOLDERS-004.4, SELFOLDERS-004.5, SELFOLDERS-004.7, SELFOLDERS-004.8
	test('tags and removes the tags with a bottom sheet confirm', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE)
		await tagAndRemove(page, testInfo, 'phone')
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
	})
})

// spec: SELFOLDERS-004.5, SELFOLDERS-004.9
test('ends partial when a sidecar changed since it was read, lists the file and retries it', async ({ page }, testInfo) => {
	await scanned(page)
	let refuse = true
	await page.route('**/api/v1/sidecars', async (route) => {
		if (route.request().method() !== 'PUT' || !refuse) {
			await route.continue()
			return
		}
		const sent = (route.request().postDataJSON() as { sidecars: unknown[] }).sidecars.length
		await route.fulfill({ json: { sidecars: Array.from({ length: sent }, () => ({ result: 'changed' })) } })
	})

	await page.locator('[data-step-tag]').click()
	await page.getByRole('dialog').getByRole('button', { name: 'Tag 3 photos' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('failed')
	await page.getByRole('button', { name: 'Details' }).click()
	await expect(page.locator('[data-tag-failures]')).toContainText('changed since it was read')
	await screenshots(page, testInfo, 'partial')

	refuse = false
	await page.getByRole('button', { name: 'Try failed files again' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 3 photos')
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toContain(TAG)
})
