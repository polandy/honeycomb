// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Route, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const SELECTION = 'Library/selektion-trip-a-2010'
const TAG = 'Selektion/trip-a-2010'
/** Two requests of the tag run: 10 photos each, and enough for a page longer than the view. */
const PHOTOS = 20
const UPLOADS_AT_ONCE = 10
const CHUNK = '**/selection-folders/tag-runs/*/run'
/** The viewports the footer must hold still in, and those the page must fit without a sideways scroll. */
const SIZES = [{ width: 1440, height: 900 }, { width: 744, height: 1133 }, { width: 412, height: 915 }]
const FIT_SIZES = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]

/** A 1x1 grey TIFF: the header, one directory of eight entries and the pixel in the last value. */
function tiff(): Buffer {
	const entries = [[256, 3, 1], [257, 3, 1], [258, 3, 8], [259, 3, 1], [262, 3, 1], [273, 4, 8], [278, 3, 1], [279, 4, 1]] as const
	const file = Buffer.alloc(8 + 2 + 2 + entries.length * 12 + 4)
	file.write('II*\0', 0, 'latin1')
	file.writeUInt32LE(10, 4)
	file.writeUInt8(0x80, 8)
	file.writeUInt16LE(entries.length, 10)
	entries.forEach(([tag, type, value], index) => {
		const at = 12 + index * 12
		file.writeUInt16LE(tag, at)
		file.writeUInt16LE(type, at + 2)
		file.writeUInt32LE(1, at + 4)
		file.writeUInt32LE(value, at + 8)
	})
	return file
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `selfoot-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, 'Library', user.username)
	await createFolder(page, SELECTION, user.username)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Uploads photos without an original, each with its own capture time. */
async function lonePhotos(page: Page, count: number): Promise<void> {
	const numbers = Array.from({ length: count }, (_, index) => index)
	for (let start = 0; start < count; start += UPLOADS_AT_ONCE) {
		await Promise.all(numbers.slice(start, start + UPLOADS_AT_ONCE).map((at) => upload(page, `${SELECTION}/${String(at + 1).padStart(3, '0')}.jpg`, withCaptureTime(JPEG, `2012:03:04 05:06:${String(at).padStart(2, '0')}`), user.username)))
	}
}

async function scanned(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
}

/** Keeps every request for a chunk until it is let go. */
async function holdChunks(page: Page) {
	const waiting: Route[] = []
	let arrived = () => {}
	await page.route(CHUNK, (route) => {
		waiting.push(route)
		arrived()
	})
	return {
		/** The next held request. */
		async next(): Promise<Route> {
			if (waiting.length === 0) {
				await new Promise<void>((resolve) => (arrived = resolve))
			}
			return waiting.shift()!
		},
	}
}

async function pressTag(page: Page, count: number): Promise<void> {
	await page.locator('[data-step-tag]').click()
	await page.getByRole('dialog').getByRole('button', { name: `Tag ${count} photos` }).click()
}

/** Opens the folder so the page is longer than the view, and scrolls it to its end. */
async function longPageAtItsBottom(page: Page, photos: number): Promise<void> {
	await page.locator('.folder-list__open').first().click()
	await expect(page.locator('.folder-detail [data-copy]')).toHaveCount(photos)
	const scrolled = await page.locator('[data-step-footer]').evaluate((footer) => {
		let scroller = footer.parentElement
		while (scroller !== null && !(scroller.scrollHeight > scroller.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY))) {
			scroller = scroller.parentElement
		}
		const page = scroller ?? document.scrollingElement!
		page.scrollTo(0, page.scrollHeight)
		return page.scrollTop
	})
	expect(scrolled).toBeGreaterThan(0)
}

/** The footer's box in whole pixels, as a sticky element rounds to the scroll position. */
async function footerBox(page: Page) {
	const { x, y, width, height } = (await page.locator('[data-step-footer]').boundingBox())!
	return { left: Math.round(x), bottom: Math.round(y + height), width: Math.round(width), height: Math.round(height) }
}

/** The visible elements that reach past the viewport's sides; what an ellipsis hides is inside its own box. */
async function expectNoSidewaysScroll(page: Page): Promise<void> {
	const { past, scrolls } = await page.evaluate(() => ({
		past: [...document.querySelectorAll<HTMLElement>('.selection-folders-page *')].filter((element) => {
			const box = element.getBoundingClientRect()
			return element.checkVisibility({ visibilityProperty: true }) && box.width > 0 && (box.left < -0.5 || box.right > document.documentElement.clientWidth + 0.5)
		}).map((element) => element.className || element.tagName),
		scrolls: document.scrollingElement!.scrollWidth > document.scrollingElement!.clientWidth,
	}))
	expect(past, 'elements past the viewport').toEqual([])
	expect(scrolls).toBe(false)
}

async function screenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.screenshot({ path: testInfo.outputPath(`selection-folders-footer-${name}.png`), animations: 'disabled' })
}

for (const size of SIZES) {
	// spec: SELFOLDERS-004.14, SELFOLDERS-006.10
	test(`shows step 1 in the footer where it was pressed and keeps the footer still at ${size.width}x${size.height}`, async ({ page }, testInfo) => {
		await page.setViewportSize(size)
		await lonePhotos(page, PHOTOS)
		await scanned(page)
		await longPageAtItsBottom(page, PHOTOS)
		const before = await footerBox(page)
		const chunks = await holdChunks(page)
		await pressTag(page, PHOTOS)

		const first = await chunks.next()
		const status = page.locator('[data-step-footer] [data-tag-run]')
		await expect(status).toContainText('Tagging 0 of 20 photos…')
		await expect(status.locator('[data-running]')).toBeInViewport({ ratio: 1 })
		await expect(status.locator('[data-step-text]')).toBeInViewport({ ratio: 1 })
		await expect(status.getByRole('button', { name: 'Stop' })).toBeInViewport({ ratio: 1 })
		expect(await footerBox(page)).toEqual(before)

		await first.continue()
		const second = await chunks.next()
		await expect(status).toContainText('Tagging 10 of 20 photos…')
		await screenshot(page, testInfo, `running-${size.width}`)
		expect(await footerBox(page)).toEqual(before)

		await second.continue()
		await expect(status).toContainText('Tagged 20 photos')
		await expect(status.locator('[data-step-hint]')).toHaveText('Next: move 20 photos into trip folders, at the end of the page')
		await expect(page.locator('[data-result-card]')).toContainText('No copies to trash in this folder')
		expect(await footerBox(page)).toEqual(before)
		const toast = (await page.locator('.undo-toast--shown').boundingBox())!
		expect(toast.y + toast.height).toBeLessThan((await page.locator('[data-step-footer]').boundingBox())!.y)
		await screenshot(page, testInfo, `ended-${size.width}`)
	})
}

// spec: SELFOLDERS-004.9, SELFOLDERS-004.13
test('tags a TIFF and a renamed photo in their sidecars and names a deleted one with Scan again', async ({ page }, testInfo) => {
	await lonePhotos(page, 2)
	await upload(page, `${SELECTION}/scan.tif`, tiff(), user.username)
	await scanned(page)
	const dav = `/remote.php/dav/files/${user.username}/${SELECTION}`
	const renamed = await page.request.fetch(`${dav}/001.jpg`, { method: 'MOVE', headers: { ...(await apiHeaders(page)), Destination: `${dav}/renamed.jpg` } })
	expect(renamed.status()).toBe(201)
	expect((await page.request.delete(`${dav}/002.jpg`, { headers: await apiHeaders(page) })).status()).toBe(204)

	await pressTag(page, 3)
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 2 photos · 1 failed')
	for (const name of ['scan.tif', 'renamed.jpg']) {
		const sidecar = await page.request.get(`${dav}/${name}.xmp`, { headers: await apiHeaders(page) })
		expect(sidecar.status()).toBe(200)
		expect(await sidecar.text()).toContain(TAG)
	}

	await page.getByRole('button', { name: 'Details' }).click()
	const dialog = page.getByRole('dialog')
	await expect(dialog.locator('[data-left-photos] li')).toHaveText([/002\.jpg: no longer in your files; scan again$/])
	await expect(dialog.getByRole('button', { name: 'Try failed files again' })).toHaveCount(0)
	await screenshot(page, testInfo, 'gone')
	await dialog.getByRole('button', { name: 'Scan again' }).click()
	await expect(page.locator('[data-scan-run]')).toContainText('Scanned 2 photos')

	await page.getByRole('button', { name: 'Remove these tags' }).first().click()
	await expect(page.locator('[data-tag-run]')).toContainText('Removed the tags from 2 photos')
	expect(await (await page.request.get(`${dav}/scan.tif.xmp`, { headers: await apiHeaders(page) })).text()).not.toContain(TAG)
})

// spec: SELFOLDERS-004.14
test('keeps the footer at the bottom of a short page and fits it without a sideways scroll, while step 1 runs and after it', async ({ page }) => {
	await lonePhotos(page, 2)
	await scanned(page)
	const before = await footerBox(page)
	expect(before.bottom).toBe(await page.locator('.selection-folders-page').evaluate((element) => Math.round(element.parentElement!.getBoundingClientRect().bottom)))
	const chunks = await holdChunks(page)
	await pressTag(page, 2)
	const held = await chunks.next()
	expect(await footerBox(page)).toEqual(before)
	for (const size of FIT_SIZES) {
		await page.setViewportSize(size)
		await expectNoSidewaysScroll(page)
	}
	await held.continue()
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 2 photos')
	for (const size of FIT_SIZES) {
		await page.setViewportSize(size)
		await expectNoSidewaysScroll(page)
	}
})
