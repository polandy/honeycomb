// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, upload } from './files.ts'
import { deleteUser, logIn, occ, runBackgroundJob, withoutSampleFiles } from './server.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const fixture = (name: string) => readFileSync(`${FIXTURES}/${name}`)
const ORIGINAL = 'Library/01-city-a/IMG_3107.jpg'
const SELECTION = 'Library/selektion-trip-a-2010'
const EDITED = `${SELECTION}/019-IMG_3107.jpg`
const PHONE = { width: 427, height: 952 }
const TAG = 'Selektion/trip-a-2010'
const PAGE = '/index.php/apps/honeycomb/selection-folders'
/** A page of Nextcloud without honeycomb. */
const OTHER_APP = '/index.php/settings/user'
const TAG_JOB = 'TagSelectionFolders'
const CHUNK = '**/selection-folders/tag-runs/*/run'
/** The viewports the page must fit without a sideways scroll. */
const FIT_SIZES = [{ width: 1194, height: 834 }, { width: 390, height: 844 }, { width: 360, height: 800 }]

/** The library of the test's user: an original, a selection folder with an identical, an edited and a lone copy. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[ORIGINAL, fixture('lightroom-original.jpg')],
	[`${SELECTION}/016-IMG_3107.jpg`, fixture('lightroom-original.jpg')],
	[EDITED, fixture('edited-one-pixel.jpg')],
	[`${SELECTION}/020-landscape.jpg`, JPEG],
]

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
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

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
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
	await page.goto(PAGE)
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
}

/** Starts step 1 over the three photos. */
async function pressTag(page: Page): Promise<void> {
	await page.locator('[data-step-tag]').click()
	await page.getByRole('dialog').getByRole('button', { name: 'Tag 3 photos' }).click()
}

/** Starts step 1 and leaves the page before it wrote a photo: no chunk it asks for reaches the server. Answers the id of the run. */
async function leaveDuringTagging(page: Page): Promise<string> {
	await page.route(CHUNK, () => undefined)
	const asked = page.waitForRequest(CHUNK)
	await pressTag(page)
	const runId = /tag-runs\/([^/]+)\/run/.exec((await asked).url())![1]!
	await page.goto(OTHER_APP)
	await page.unroute(CHUNK)
	return runId
}

/** Expects the page not to scroll sideways and no button, line or text of it to end past the viewport. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
	expect(await page.evaluate(() => {
		const width = document.documentElement.clientWidth
		const past = [...document.querySelectorAll('.selection-folders-page button, .selection-folders-page p, .selection-folders-page footer')].filter((element) => element.getBoundingClientRect().right > width + 1)
		return { sideways: document.scrollingElement!.scrollWidth > width, past: past.map((element) => element.textContent) }
	})).toEqual({ sideways: false, past: [] })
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

// spec: SELFOLDERS-004.5, SELFOLDERS-004.9, SELFOLDERS-004.16
test('leaves a sidecar it cannot read safely as it is, names it and tags the photo on a retry', async ({ page }, testInfo) => {
	const broken = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><broken'
	await upload(page, `${ORIGINAL}.xmp`, Buffer.from(broken), user.username)
	await scanned(page)

	await pressTag(page)
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 2 photos · 1 failed')
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toBe(broken)
	await page.getByRole('button', { name: 'Details' }).click()
	await expect(page.locator('[data-left-photos] li')).toHaveText([/IMG_3107\.jpg: its sidecar cannot be changed safely$/])
	await screenshots(page, testInfo, 'partial')

	expect((await page.request.delete(`/remote.php/dav/files/${user.username}/${ORIGINAL}.xmp`, { headers: await apiHeaders(page) })).status()).toBe(204)
	await page.getByRole('button', { name: 'Try failed files again' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 3 photos')
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toContain(TAG)
})

// spec: SELFOLDERS-004.17, SELFOLDERS-005.1
test('writes the tags with the page closed, and opens step 2 once the user returns', async ({ page }, testInfo) => {
	await scanned(page)
	await leaveDuringTagging(page)
	expect(await exists(page, `${ORIGINAL}.xmp`, user.username)).toBe(false)

	runBackgroundJob(TAG_JOB)
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toContain(TAG)
	expect(await textOf(page, `${EDITED}.xmp`)).toContain('Derivative')

	await page.goto(PAGE)
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 3 photos')
	await expect(page.locator('[data-step-trash]')).toBeEnabled()
	await screenshots(page, testInfo, 'returned')
})

// spec: SELFOLDERS-004.14, SELFOLDERS-004.17, SELFOLDERS-004.18
test('keeps a scan back while a tag run is paused, and goes on with Resume in the footer', async ({ page }, testInfo) => {
	await scanned(page)
	const runId = await leaveDuringTagging(page)
	expect((await page.request.post(`/index.php/apps/honeycomb/api/v1/selection-folders/tag-runs/${runId}/pause`, { headers: await apiHeaders(page) })).status()).toBe(200)

	await page.goto(PAGE)
	const status = page.locator('[data-tag-run]')
	await expect(status).toContainText('Paused')
	for (const size of FIT_SIZES) {
		await page.setViewportSize(size)
		await expect(status.getByRole('button', { name: 'Resume' })).toBeInViewport({ ratio: 1 })
		await expectNoSidewaysScroll(page)
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-tag-paused-${size.width}.png`), animations: 'disabled' })
	}
	await page.getByRole('button', { name: 'Scan again' }).click()
	await expect(page.getByText('The tag run has not ended yet. Scan once it has.')).toBeVisible()
	await expectNoSidewaysScroll(page)

	await status.getByRole('button', { name: 'Resume' }).click()
	await expect(status).toContainText('Tagged 3 photos')
	expect(await textOf(page, `${ORIGINAL}.xmp`)).toContain(TAG)
})
