// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, openLoupe, putSettings, resetViewState } from './cull.ts'
import { CLIP, createFolder, JPEG, RAW, upload } from './files.ts'
import { emulateIpad, IPAD_MINI } from './touch-targets.ts'

/** Checks the series frame hugs the photo row: the strip, the frame and its tab are as high as the photos, the tab right before the first. */
async function expectFrameHugsPhotos(loupe: Locator): Promise<void> {
	const filmstrip = loupe.getByRole('navigation', { name: 'Filmstrip' })
	const tab = filmstrip.getByRole('button', { name: 'Series of 2 – compare' })
	await expect(tab).toBeVisible()
	// One frame measures every box, so the loupe's reflow as the series forms cannot move one between two reads.
	const { strip, frame, tabBox, photo } = await filmstrip.evaluate((element) => {
		const box = (selector: string) => element.querySelector(selector)!.getBoundingClientRect().toJSON() as DOMRect
		return { strip: element.getBoundingClientRect().toJSON() as DOMRect, frame: box('.loupe-filmstrip__frame'), tabBox: box('.loupe-filmstrip__tab'), photo: box('[aria-label="IMG_0001"]') }
	})

	expect(strip.height).toBe(photo.height)
	expect([frame.y, frame.height]).toEqual([photo.y, photo.height])
	expect([tabBox.y, tabBox.height]).toEqual([photo.y, photo.height])
	expect(tabBox.width).toBeGreaterThanOrEqual(44)
	expect(tabBox.x + tabBox.width).toBe(photo.x)
	expect(tabBox.x).toBe(frame.x)
}

// spec: LOUPE-001.19
test('hugs the photo row with the series frame and puts its tab in a column before the first photo, with a mouse', async ({ page }) => {
	await expectFrameHugsPhotos(await openLoupe(page))
})

test.describe('with a finger', () => {
	test.use({ hasTouch: true })

	for (const orientation of Object.keys(IPAD_MINI) as (keyof typeof IPAD_MINI)[]) {
		// spec: LOUPE-001.19
		test(`hugs the photo row with the series frame and puts its tab in a column before the first photo, in iPad ${orientation}`, async ({ page }) => {
			await emulateIpad(page, orientation)
			await expectFrameHugsPhotos(await openLoupe(page))
		})
	}
})

// spec: LOUPE-001.47
test('shows the video tile and the photo fallback for thumbnails that answer 404, the strip unmoved and its marks on top', async ({ page }, testInfo) => {
	await page.route('**/api/v1/image?*', (route) => route.fulfill({ status: 404 }))
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await putSettings(page, {})
	const folder = `Strip ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.CR3`, RAW)
	await upload(page, `${folder}/clip.webm`, CLIP)
	await cullFolder(page, folder)
	const tile = page.getByRole('gridcell', { name: /^IMG_0001/ })
	await expect(tile).toHaveClass(/photo-tile--failed/)
	// The first click on a failed tile loads its preview again, the second opens it (GRID-001.23).
	await tile.click()
	await tile.click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('p')
	const strip = loupe.getByRole('navigation', { name: 'Filmstrip' })
	const photo = strip.getByRole('button', { name: 'IMG_0001' })
	const video = strip.getByRole('button', { name: 'clip' })

	await expect(photo.locator('.preview-fallback')).toBeVisible()
	await expect(video.locator('.preview-fallback')).toBeVisible()
	await expect(video.locator('.video-mark')).toBeVisible()
	await expect(photo.locator('.video-mark')).toHaveCount(0)
	await expect(strip.locator('img')).toHaveCount(0)
	const [first, second] = [(await photo.boundingBox())!, (await video.boundingBox())!]
	expect([first.width, first.height, second.width, second.height]).toEqual([56, 56, 56, 56])
	expect(Math.abs(second.x - first.x)).toBe(56)
	for (const mark of [photo.locator('.loupe-filmstrip__kind'), photo.locator('.loupe-filmstrip__flag')]) {
		await expect(mark).toBeVisible()
		expect(await mark.evaluate((element) => {
			const box = element.getBoundingClientRect()
			// The marks take no taps, which would hide them from the hit test.
			;(element as HTMLElement).style.pointerEvents = 'auto'
			const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
			return element.contains(hit)
		})).toBe(true)
	}
	// The type stays readable: at least 12 px, and above the flag mark.
	const type = photo.locator('.preview-fallback__type')
	await expect(type).toHaveCSS('font-size', '12px')
	const [label, flag] = [(await type.boundingBox())!, (await photo.locator('.loupe-filmstrip__flag').boundingBox())!]
	expect(label.y + label.height).toBeLessThanOrEqual(flag.y)
	await strip.screenshot({ path: testInfo.outputPath('filmstrip-no-preview.png') })
	await page.screenshot({ path: testInfo.outputPath('loupe-filmstrip-no-preview.png') })
	await putSettings(page, E2E_SETTINGS)
})
