// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, openLoupe, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload, withCaptureTime } from './files.ts'

const IPAD_LANDSCAPE = { width: 1180, height: 820 }
const IPAD_PORTRAIT = { width: 820, height: 1180 }
/** EXIF orientation: turn 90° clockwise to show upright. */
const ROTATE_CW = 6
const ASPECT_TOLERANCE = 0.02

/** How many stage images are visible and reach into both the stage and the viewport. */
function photosInView(page: Page) {
	return page.evaluate(() => {
		const stage = document.querySelector('.loupe-stage')!.getBoundingClientRect()
		return [...document.querySelectorAll('.loupe-stage img')].filter((image) => {
			const box = image.getBoundingClientRect()
			const width = Math.min(box.right, stage.right, window.innerWidth) - Math.max(box.left, stage.left, 0)
			const height = Math.min(box.bottom, stage.bottom, window.innerHeight) - Math.max(box.top, stage.top, 0)
			return width > 0 && height > 0 && image.checkVisibility({ visibilityProperty: true, opacityProperty: true })
		}).length
	})
}

/** Culls _MG_1030, the EXIF-rotated _MG_1031 JPG+CR2 pair and _MG_1032, and opens the pair in the loupe. */
async function openRotatedPair(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Rotated ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/_MG_1030.jpg`, withCaptureTime(JPEG, '2026:11:10 12:00:00'))
	await upload(page, `${folder}/_MG_1031.JPG`, withCaptureTime(JPEG, '2026:11:10 12:00:01', ROTATE_CW))
	await upload(page, `${folder}/_MG_1031.CR2`, RAW)
	await upload(page, `${folder}/_MG_1032.jpg`, withCaptureTime(JPEG, '2026:11:10 12:00:02'))

	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^_MG_1031/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const guide = loupe.getByRole('dialog', { name: 'How to cull' })
	await guide.getByRole('button', { name: 'Got it' }).click()
	await expect(guide).toBeHidden()
	return loupe
}

/** Asserts the rotated photo alone is in view, upright and undistorted, and keeps a screenshot. */
async function expectRotatedAlone(page: Page, loupe: Locator, testInfo: TestInfo, shot: string) {
	const photo = loupe.getByRole('img', { name: '_MG_1031' })
	await expect(photo).toHaveJSProperty('complete', true)
	expect(await photosInView(page)).toBe(1)
	const box = (await photo.boundingBox())!
	const natural = await photo.evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight)
	expect(box.height).toBeGreaterThan(box.width)
	expect(Math.abs(box.width / box.height - natural)).toBeLessThan(ASPECT_TOLERANCE)
	await page.screenshot({ path: testInfo.outputPath(shot) })
}

// spec: LOUPE-001.18
test('shows only the rotated pair, upright, at iPad landscape and portrait', async ({ page }, testInfo) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	const loupe = await openRotatedPair(page)
	await expectRotatedAlone(page, loupe, testInfo, 'loupe-ipad-landscape.png')

	// The stage refits from its ResizeObserver and counts each fit, so wait for the next one.
	const stage = loupe.locator('.loupe-stage')
	const fitSeq = Number(await stage.getAttribute('data-fit-seq'))
	await page.setViewportSize(IPAD_PORTRAIT)
	await expect(stage).toHaveAttribute('data-fit-seq', String(fitSeq + 1))
	await expectRotatedAlone(page, loupe, testInfo, 'loupe-ipad-portrait.png')

	await page.keyboard.press('ArrowRight')
	await expect(loupe.getByRole('heading', { name: '_MG_1032' })).toBeVisible()
	expect(await photosInView(page)).toBe(1)
})

// spec: LOUPE-001.18
test('shows only the rotated pair, upright, in browser fullscreen', async ({ page }, testInfo) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	const loupe = await openRotatedPair(page)

	await page.keyboard.press('f')
	await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
	await expectRotatedAlone(page, loupe, testInfo, 'loupe-fullscreen.png')

	await page.keyboard.press('ArrowLeft')
	await expect(loupe.getByRole('heading', { name: '_MG_1030' })).toBeVisible()
	expect(await photosInView(page)).toBe(1)
})

// spec: LOUPE-001.10
test('goes fullscreen by the button, keeps one photo and Pick, and leaves by the button', async ({ page }, testInfo) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	const loupe = await openRotatedPair(page)

	await loupe.getByRole('button', { name: 'Enter fullscreen' }).click()
	await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
	await expect(loupe.getByRole('button', { name: 'Leave fullscreen' })).toBeVisible()
	await expectRotatedAlone(page, loupe, testInfo, 'loupe-fullscreen-button.png')

	await page.keyboard.press('p')
	await expect(loupe.getByRole('heading', { name: '_MG_1032' })).toBeVisible()
	expect(await photosInView(page)).toBe(1)

	await loupe.getByRole('button', { name: 'Leave fullscreen' }).click()
	await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false)
	await expect(loupe.getByRole('button', { name: 'Enter fullscreen' })).toBeVisible()
})

// spec: LOUPE-001.18, LOUPE-001.20
test('puts the pinned filmstrip and rating row below the one photo in landscape', async ({ page }, testInfo) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { ...E2E_SETTINGS, filmstripPinned: true, ratingRowPinned: true })
	try {
		const loupe = await openRotatedPair(page)
		await expectRotatedAlone(page, loupe, testInfo, 'loupe-pinned.png')
		const stage = (await loupe.locator('.loupe-stage').boundingBox())!
		const strip = (await loupe.getByRole('navigation', { name: 'Filmstrip' }).boundingBox())!
		const row = (await loupe.locator('.action-bar__row').boundingBox())!
		expect(strip.y).toBeGreaterThanOrEqual(stage.y + stage.height)
		expect(row.y).toBeGreaterThanOrEqual(strip.y + strip.height)
	} finally {
		await putSettings(page, E2E_SETTINGS)
	}
})

// spec: LOUPE-001.20
test('fits the photo between the title row and the pinned filmstrip in landscape', async ({ page }) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { ...E2E_SETTINGS, filmstripPinned: true })
	try {
		const loupe = await openRotatedPair(page)
		const title = (await loupe.locator('.photo-loupe__top').boundingBox())!
		const stage = (await loupe.locator('.loupe-stage').boundingBox())!
		const strip = (await loupe.getByRole('navigation', { name: 'Filmstrip' }).boundingBox())!
		expect(stage.y).toBeGreaterThanOrEqual(title.y + title.height)
		expect(stage.y + stage.height).toBeLessThanOrEqual(strip.y)
	} finally {
		await putSettings(page, E2E_SETTINGS)
	}
})

// spec: LOUPE-001.20
test('hides the pinned title row and filmstrip in the chrome-free mode', async ({ page }) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { ...E2E_SETTINGS, filmstripPinned: true })
	try {
		const loupe = await openRotatedPair(page)
		await expect(loupe.locator('.photo-loupe__top')).toBeVisible()
		await page.keyboard.press('Tab')
		await expect(loupe.locator('.photo-loupe__top')).toBeHidden()
		await expect(loupe.getByRole('navigation', { name: 'Filmstrip' })).toBeHidden()
	} finally {
		await putSettings(page, E2E_SETTINGS)
	}
})

// spec: LOUPE-001.21
test('opens the info panel as a bottom sheet over the action bar on a phone', async ({ page }, testInfo) => {
	const phone = { width: 390, height: 844 }
	await page.setViewportSize(phone)
	const loupe = await openRotatedPair(page)
	await page.keyboard.press('i')
	const sheet = loupe.getByRole('complementary', { name: 'Photo info' })
	await expect(sheet).toBeVisible()
	const box = (await sheet.boundingBox())!
	expect(box.x).toBe(0)
	expect(box.width).toBe(phone.width)
	expect(box.y + box.height).toBe(phone.height)
	await expect(loupe.getByRole('separator', { name: 'Resize info panel' })).toBeHidden()
	const stage = (await loupe.locator('.loupe-stage').boundingBox())!
	expect(stage.width).toBe(phone.width)
	// spec: LOUPE-001.30
	const covered = await page.evaluate(({ top, width }) => Array.from({ length: Math.floor(width / 30) }, (_, step) => document.elementFromPoint(step * 30 + 15, top + 8)?.closest('.loupe-info') !== null), { top: box.y, width: phone.width })
	expect(covered.every(Boolean)).toBe(true)
	await page.screenshot({ path: testInfo.outputPath('loupe-info-phone.png') })
})

// spec: LOUPE-001.21
test('opens the info panel as a bottom sheet in tablet portrait and keeps the side panel in landscape', async ({ page }, testInfo) => {
	const portrait = { width: 820, height: 1180 }
	await page.setViewportSize(portrait)
	const loupe = await openRotatedPair(page)
	await page.keyboard.press('i')
	const sheet = loupe.getByRole('complementary', { name: 'Photo info' })
	await expect(sheet).toBeVisible()
	const box = (await sheet.boundingBox())!
	expect(box.x).toBe(0)
	expect(box.width).toBe(portrait.width)
	expect(box.y + box.height).toBe(portrait.height)
	expect(box.height).toBeLessThanOrEqual(portrait.height * 0.45)
	await expect(loupe.getByRole('separator', { name: 'Resize info panel' })).toBeHidden()
	expect((await loupe.locator('.loupe-stage').boundingBox())!.width).toBe(portrait.width)
	await page.screenshot({ path: testInfo.outputPath('loupe-info-tablet-portrait.png') })

	await page.setViewportSize({ width: portrait.height, height: portrait.width })
	// The sheet's state is its own: the side panel shows as remembered, here closed (LOUPE-001.50).
	await expect(sheet).toBeHidden()
	await page.keyboard.press('i')
	await expect(loupe.getByRole('separator', { name: 'Resize info panel' })).toBeVisible()
	expect((await sheet.boundingBox())!.width).toBeLessThan(portrait.height / 2)
})

for (const [device, viewport] of [['a phone', { width: 390, height: 844 }], ['tablet portrait', { width: 820, height: 1180 }]] as const) {
	// spec: LOUPE-001.50
	test(`starts the info sheet closed on ${device} over a remembered open panel`, async ({ page }) => {
		await page.setViewportSize(viewport)
		const loupe = await openLoupe(page, false, { info_panel_open: true })
		const sheet = loupe.getByRole('complementary', { name: 'Photo info' })
		await expect(sheet).toBeHidden()

		await page.keyboard.press('i')
		await page.keyboard.press('ArrowRight')
		await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
		await expect(sheet).toBeVisible()
		await page.keyboard.press('ArrowLeft')
		await page.keyboard.press('i')
		await expect(sheet).toBeHidden()
		await loupe.getByRole('button', { name: 'Reject', exact: true }).click()

		await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
	})
}

// spec: LOUPE-001.23
test('lays the info panel out in 32 px rows with left-aligned muted labels', async ({ page }, testInfo) => {
	await page.setViewportSize(IPAD_LANDSCAPE)
	const loupe = await openRotatedPair(page)
	await page.keyboard.press('i')
	const panel = loupe.getByRole('complementary', { name: 'Photo info' })
	await expect(panel.getByText('Sidecars')).toBeVisible()
	const rows = await panel.locator('dl').first().evaluate((list) => {
		const probe = document.createElement('span')
		probe.style.color = 'var(--color-text-maxcontrast)'
		list.append(probe)
		const muted = getComputedStyle(probe).color
		probe.remove()
		const tracks = getComputedStyle(list).gridTemplateRows.split(' ').map(parseFloat)
		return [...list.querySelectorAll('dt')].map((term, at) => ({
			track: tracks[at],
			value: term.nextElementSibling!.getBoundingClientRect().height,
			align: getComputedStyle(term).textAlign,
			muted: getComputedStyle(term).color === muted,
		}))
	})
	expect(rows.length).toBeGreaterThan(3)
	for (const row of rows) {
		// A value that wraps makes its row taller; every other row is 32 px.
		expect(row).toMatchObject({ track: Math.max(32, row.value), align: expect.stringMatching(/^(start|left)$/), muted: true })
	}
	await page.screenshot({ path: testInfo.outputPath('loupe-info-panel.png') })
})
