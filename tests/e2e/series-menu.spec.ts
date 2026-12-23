// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, seriesSaved } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'

/** Pixel 9 Pro in portrait. */
const PHONE = { width: 410, height: 914 }
const DESKTOP = { width: 1440, height: 900 }
// Top of the compare, within the 1200 px screenshot width (docs/dev/02-workflow.md §2.7)
const COMPARE_TOP = { x: 0, y: 0, width: 1200, height: 470 }
/** The series badge's start inset in px (photo-tile.css). */
const SERIES_BADGE_INSET = 6

/** A burst of three photos a second apart, and two loose photos hours later. */
const PHOTOS = [['IMG_0001', '10:00:01'], ['IMG_0002', '10:00:02'], ['IMG_0003', '10:00:03'], ['IMG_0004', '13:00:00'], ['IMG_0005', '16:00:00']] as const

/** Culls a new folder of the photos from the view state every test starts from. */
async function cullPhotos(page: Page): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Series menu ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [name, time] of PHOTOS) {
		await upload(page, `${folder}/${name}.jpg`, withCaptureTime(JPEG, `2026:11:10 ${time}`))
	}
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(PHOTOS.length)
	return folder
}

/** Opens the series entries: the *Series…* menu, or *More* where the row is short (GRID-003.22). */
async function openSeries(page: Page): Promise<void> {
	const bar = page.locator('.selection-bar')
	const series = bar.getByRole('button', { name: 'Series…', exact: true })
	await (await series.isVisible() ? series : bar.getByRole('button', { name: 'More', exact: true })).click()
}

/** Selects the photos in a fresh selection, opens *Series…* and checks its heading. */
async function openMenu(page: Page, names: readonly string[], caption: string): Promise<void> {
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	for (const name of names) {
		await page.getByRole('gridcell', { name: new RegExp(`^${name}`) }).click()
	}
	await openSeries(page)
	await expect(page.getByText(caption, { exact: true })).toBeVisible()
}

/** Chooses an entry of the open menu and waits for its toast and its write. */
async function choose(page: Page, entry: RegExp, toast: string): Promise<void> {
	const saved = seriesSaved(page)
	await page.getByRole('menuitem', { name: entry }).click()
	await expect(page.getByText(toast)).toBeVisible()
	await saved
	await page.getByRole('button', { name: 'Done' }).click()
}

test.describe('on a phone', () => {
	test.use({ hasTouch: true })

	// spec: SERIES-005.4, SERIES-005.6
	test('makes a new series of loose photos and adds a photo to it from the grid, kept after a reload', async ({ page }) => {
		await page.setViewportSize(PHONE)
		const folder = await cullPhotos(page)

		await openMenu(page, ['IMG_0004'], '1 photo, none in a series')
		await expect(page.getByRole('menuitem', { name: /New series from 1 photo/ })).toBeDisabled()
		await page.keyboard.press('Escape')
		// The 44 px controls of a touch screen leave room for four tiles; the fifth renders once scrolled to.
		await page.getByRole('gridcell').last().scrollIntoViewIfNeeded()
		await page.getByRole('gridcell', { name: /^IMG_0005/ }).click()
		await openSeries(page)
		await choose(page, /New series from 2 photos/, 'Made a series of 2 photos')

		await page.reload()
		await cullFolder(page, folder)
		await openMenu(page, ['IMG_0004'], '1 photo in series ⧉ 2')
		await page.keyboard.press('Escape')
		await page.getByRole('gridcell', { name: /^IMG_0003/ }).click()
		await openSeries(page)
		await expect(page.getByRole('menuitem', { name: /Merge 2 series · 5 photos/ })).toBeVisible()
	})
})

// spec: SERIES-005.7, SERIES-005.11, SERIES-005.17
test('merges two series and removes a photo from its series on a desktop, kept after a reload, the series badged and subtitled as edited by hand', async ({ page }, testInfo) => {
	await page.setViewportSize(DESKTOP)
	const folder = await cullPhotos(page)

	await openMenu(page, ['IMG_0004', 'IMG_0005'], '2 photos, none in a series')
	await choose(page, /New series from 2 photos/, 'Made a series of 2 photos')
	await openMenu(page, ['IMG_0001', 'IMG_0004'], '2 photos in 2 series')
	await choose(page, /Merge 2 series · 5 photos/, 'Merged 2 series · 5 photos')
	await openMenu(page, ['IMG_0002'], '1 photo in series ⧉ 5')
	await choose(page, /Remove 1 photo from its series/, 'Removed IMG_0002 from the series')

	await page.reload()
	await cullFolder(page, folder)
	const first = page.getByRole('gridcell', { name: /^IMG_0001.*Series edited by hand/ })
	await expect(first.locator('.photo-tile__series .app-icon')).toHaveCount(1)
	// A JPG only tile has no pair badge; the series badge stays at the tile's start inset (photo-tile.css).
	const tile = await first.boundingBox()
	const badge = await first.locator('.photo-tile__series').boundingBox()
	expect((badge?.x ?? 0) - (tile?.x ?? 0)).toBeCloseTo(SERIES_BADGE_INSET, 0)
	await first.screenshot({ path: testInfo.outputPath('series-badge-pinned.png'), animations: 'disabled' })
	await first.getByRole('button', { name: 'Series of 4 – compare' }).click()
	await expect(page.locator('.series-compare__subtitle')).toHaveText(/ · edited by hand$/)
	await page.screenshot({ path: testInfo.outputPath('series-compare-subtitle.png'), animations: 'disabled', clip: COMPARE_TOP })
	// Not Escape: a tooltip under the resting pointer takes the first one (APP-002).
	const compare = page.getByRole('dialog', { name: /^Series of 4/ })
	await compare.getByRole('button', { name: 'Close', exact: true }).click()
	await expect(compare).toBeHidden()
	await openMenu(page, ['IMG_0001', 'IMG_0002'], '1 photo in series ⧉ 4 · 1 loose')
})

// spec: SERIES-005.14, SERIES-005.15
test('marks a series done from the compare\'s menu, its photos counted as decided after a reload, and reopens it', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	const folder = await cullPhotos(page)
	const progress = page.locator('.cull-progress__count')

	await page.keyboard.press('n')
	await page.getByRole('button', { name: 'Series menu', exact: true }).click()
	const saved = seriesSaved(page)
	await page.getByRole('menuitemcheckbox', { name: /Series done/, checked: false }).click()
	await expect(page.getByText('Marked the series done')).toBeVisible()
	await expect(progress).toHaveText('3 of 5 photos decided')
	await saved

	await page.reload()
	await cullFolder(page, folder)
	await expect(progress).toHaveText('3 of 5 photos decided')
	await page.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await loupe.getByRole('button', { name: 'Series 1/3: compare' }).click()
	await page.getByRole('button', { name: 'Series menu', exact: true }).click()
	await page.getByRole('menuitemcheckbox', { name: /Series done/, checked: true }).click()
	await expect(page.getByText('Reopened the series')).toBeVisible()
	await page.keyboard.press('Escape')
	await page.keyboard.press('Escape')
	await expect(progress).toHaveText('0 of 5 photos decided')
})
