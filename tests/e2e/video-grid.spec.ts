// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { cullFolder, E2E_SETTINGS, putSettings, resetViewState, trashAnswered, writesSettled } from './cull.ts'
import { apiHeaders, CLIP, createFolder, exists, JPEG, pickLabel, trashEntry, upload } from './files.ts'

const PREVIEWS = '**/api/v1/image?*'
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1194, height: 834 }, isMobile: true, hasTouch: true },
	'phone-390': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
	'phone-360': { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** A folder of one photo and the clip, with `sidecar` as the clip's sidecar when given, culled. */
async function cullClipFolder(page: Page, sidecar?: Buffer): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await putSettings(page, {})
	const folder = `Video ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/clip.webm`, CLIP)
	if (sidecar !== undefined) {
		await upload(page, `${folder}/clip.webm.xmp`, sidecar)
	}
	await cullFolder(page, folder)
	return folder
}

/** The text of the clip's sidecar, `clip.webm.xmp` (ADR 0125). */
async function clipSidecar(page: Page, folder: string): Promise<string> {
	const sidecar = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${folder}/clip.webm.xmp`, { headers: await apiHeaders(page) })
	expect(sidecar.status()).toBe(200)
	return sidecar.text()
}

/** Asserts that the page does not scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
	const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
	expect(scroll).toBeLessThanOrEqual(client)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: LISTING-001.26, GRID-001.41, LOUPE-001.45, XMP-001.38
		test('shows a video with its duration, plays it in the loupe and keeps its Pick and stars in clip.webm.xmp across a reload', async ({ page }, testInfo) => {
			await page.route(PREVIEWS, (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: JPEG }))
			const folder = await cullClipFolder(page)

			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(grid.getByRole('gridcell')).toHaveCount(2)
			const tile = grid.getByRole('gridcell', { name: /^clip/ })
			await expect(tile.locator('.photo-tile__video')).toHaveText('0:02')
			await expect(tile.locator('img')).toBeVisible()
			await expectNoSidewaysScroll(page)
			await tile.screenshot({ path: testInfo.outputPath('video-tile.png') })

			await tile.click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			const video = loupe.locator('video')
			await expect(video).toBeVisible()
			await expect(video).toHaveAttribute('controls', '')
			await expect(video).toHaveJSProperty('autoplay', false)
			const duration = await video.evaluate(async (element: HTMLVideoElement) => {
				if (element.readyState < HTMLMediaElement.HAVE_METADATA) {
					await new Promise((resolve) => element.addEventListener('loadedmetadata', resolve, { once: true }))
				}
				return element.duration
			})
			expect(duration).toBeCloseTo(2, 0)
			await expect(video).toHaveJSProperty('paused', true)
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath('video-loupe.png') })
			await expect(loupe.getByRole('button', { name: 'Toggle fit and 100 percent' })).toHaveCount(0)
			await expect(loupe.locator('.loupe-title-row__lookalikes')).toHaveCount(0)
			await loupe.getByRole('button', { name: 'More' }).click()
			await expect(page.getByRole('menuitemcheckbox', { name: 'Filmstrip' })).toBeVisible()
			await expect(page.getByRole('menuitem', { name: /^Rotate/ })).toHaveCount(0)
			await expect(page.getByRole('menuitem', { name: 'Copies and similar…' })).toHaveCount(0)
			await page.keyboard.press('Escape')
			await expect(page.getByRole('menuitemcheckbox', { name: 'Filmstrip' })).toBeHidden()

			await page.keyboard.press('4')
			await expect(page.getByRole('status').filter({ hasText: 'Rated clip ★★★★' })).toBeVisible()
			await page.keyboard.press('p')
			await loupe.getByRole('button', { name: 'Close loupe' }).click()
			await expect(loupe).toBeHidden()
			await writesSettled(page)
			const sidecar = await clipSidecar(page, folder)
			expect(sidecar).toContain('PickLabel')
			expect(sidecar).toContain('Rating')

			await page.route(PREVIEWS, (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: JPEG }))
			await cullFolder(page, folder)
			const reloaded = page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^clip/ })
			await expect(reloaded).toHaveAttribute('aria-label', /Picked/)
			await expect(reloaded).toHaveAttribute('aria-label', /4 stars/)
		})
	})
}

// spec: GRID-001.41, LOUPE-001.45
test('shows a clip whose preview cannot be rendered as a No preview tile with its play mark, and still plays and decides it', async ({ page }, testInfo) => {
	await page.route(PREVIEWS, (route) => route.fulfill({ status: 404 }))
	await cullClipFolder(page)

	const tile = page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^clip/ })
	await expect(tile).toHaveClass(/photo-tile--failed/)
	await expect(tile).toContainText('No preview')
	await expect(tile.locator('.photo-tile__video')).toBeVisible()
	await tile.screenshot({ path: testInfo.outputPath('video-no-preview.png') })

	await tile.click()
	await tile.click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe.locator('video')).toBeVisible()
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('p')
	await expect(tile).toHaveAttribute('aria-label', /Picked/)
})

// spec: LISTING-001.26, XMP-001.38
test('moves a clip rejected in its sidecar to the trash bin with that sidecar, and back', async ({ page }) => {
	const folder = await cullClipFolder(page, pickLabel(1))
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)

	await page.getByRole('button', { name: 'Review rejects: 1' }).click()
	const review = page.getByRole('dialog', { name: 'Review rejects' })
	await expect(review.getByRole('button', { name: /^clip/ })).toBeVisible()
	await review.getByRole('button', { name: 'Continue: delete 1' }).click()
	const trashed = trashAnswered(page)
	await page.getByRole('dialog', { name: 'Delete 1 photo' }).getByRole('button', { name: 'Move 2 files to trash' }).click()
	await trashed
	await expect(page.getByRole('status').filter({ hasText: 'Moved 1 photo · 2 files' })).toBeVisible()

	expect(await exists(page, `${folder}/clip.webm`)).toBe(false)
	expect(await exists(page, `${folder}/clip.webm.xmp`)).toBe(false)
	for (const file of ['clip.webm', 'clip.webm.xmp']) {
		const entry = await trashEntry(page, `${folder}/${file}`)
		const restored = await page.request.fetch(entry, { method: 'MOVE', headers: await apiHeaders(page, { Destination: `${new URL(entry, page.url()).origin}/remote.php/dav/trashbin/${ADMIN.username}/restore/${entry.split('/').pop()}` }) })
		expect(restored.status()).toBe(201)
	}
	expect(await exists(page, `${folder}/clip.webm`)).toBe(true)
	expect(await exists(page, `${folder}/clip.webm.xmp`)).toBe(true)
})
