// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const PHONE = { width: 390, height: 844 }
const TABLET_PORTRAIT = { width: 820, height: 1180 }
const TABLET_11_PORTRAIT = { width: 834, height: 1194 }
const DESKTOP = { width: 1280, height: 800 }
const DESKTOP_WIDE = { width: 1440, height: 900 }
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12

/** Culls a new folder of two JPEGs. */
async function cullTwo(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Toolbar ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(2)
}

/** How many rows the toolbar's visible controls take. */
async function toolbarRows(page: Page): Promise<number> {
	return page.locator('.grid-toolbar').evaluate((toolbar, tolerance) => {
		const centres = [...toolbar.querySelectorAll('button, .cull-progress__count, .progress-bar')]
			.map((element) => element.getBoundingClientRect())
			.filter((box) => box.width > 0 && box.height > 0)
			.map((box) => box.top + box.height / 2)
			.sort((a, b) => a - b)
		return centres.filter((centre, i) => i === 0 || centre - centres[i - 1]! > tolerance).length
	}, ROW_TOLERANCE_PX)
}

// spec: GRID-001.17
test('takes at most two rows on a phone, with Review rejects and Compare series in the More menu', async ({ page }) => {
	await page.setViewportSize(PHONE)
	await cullTwo(page)

	expect(await toolbarRows(page)).toBeLessThanOrEqual(2)
	await expect(page.getByRole('button', { name: 'Review rejects' })).toBeHidden()
	await expect(page.getByRole('button', { name: 'Compare series' })).toBeHidden()
	await page.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('button', { name: 'Review rejects 0' })).toBeDisabled()
	await expect(page.getByRole('button', { name: /^Compare series: \d/ })).toBeVisible()
})

/** Whether the counter text sits on one line, and the bar is no wider than its 80 px basis. */
async function progressOneLine(page: Page) {
	return page.locator('.cull-progress').evaluate((progress) => {
		const count = [...progress.querySelectorAll('.cull-progress__count, .cull-progress__count-short')].find((text) => text.getBoundingClientRect().width > 0)!
		const bar = progress.querySelector('.cull-progress__bar')
		const lineHeight = parseFloat(getComputedStyle(count).lineHeight)
		return {
			oneLine: count.getBoundingClientRect().height < lineHeight * 1.5,
			barWidth: bar && bar.getBoundingClientRect().width > 0 ? bar.getBoundingClientRect().width : 0,
		}
	})
}

// spec: GRID-001.17
test('keeps the progress counter on one line, with the bar shrinking or hidden, on every width', async ({ page }) => {
	await cullTwo(page)
	for (const viewport of [PHONE, TABLET_PORTRAIT, DESKTOP]) {
		await page.setViewportSize(viewport)
		const { oneLine, barWidth } = await progressOneLine(page)
		expect(oneLine, `counter wraps at ${viewport.width} px`).toBe(true)
		expect(barWidth).toBeLessThanOrEqual(80)
	}
})

// spec: GRID-001.17, DELETE-002.19
test('keeps Review rejects and Compare series in the toolbar on a desktop, and Review rejects in the More menu too', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await cullTwo(page)

	await expect(page.getByRole('button', { name: 'Review rejects' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Compare series' })).toBeVisible()
	await page.getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('button', { name: 'Remove RAWs… 0' })).toBeVisible()
	await expect(page.getByRole('button', { name: /^Review rejects 0/ })).toBeDisabled()
	await expect(page.locator('.grid-more-menu').getByRole('button', { name: /^Compare series/ })).toBeHidden()
})

// spec: GRID-001.17
test('keeps two rows on a 1440 px desktop with a filter active and Resume offered', async ({ page }) => {
	await page.setViewportSize(DESKTOP_WIDE)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Toolbar ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of ['IMG_0001', 'IMG_0002', 'IMG_0003']) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/positions') && response.request().method() === 'PUT' && response.ok())
	await page.keyboard.press('ArrowRight')
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await saved
	await cullFolder(page, folder)

	await page.locator('.flag-filter').getByRole('button', { name: 'Picked' }).click()
	await expect(page.getByRole('button', { name: 'Continue where you left off' })).toBeVisible()
	await expect(page.getByRole('button', { name: /^Filters \(1\)/ })).toBeVisible()
	expect(await toolbarRows(page)).toBe(2)
})

// spec: GRID-001.17, GRID-002.13
test('keeps two rows at tablet portrait width, with the flag chips as icon and count and both tasks in the More menu', async ({ page }) => {
	await page.setViewportSize(TABLET_PORTRAIT)
	await cullTwo(page)

	expect(await toolbarRows(page)).toBe(2)
	await expect(page.locator('.cull-progress__bar')).toBeHidden()
	await expect(page.getByRole('button', { name: 'Review rejects' })).toBeHidden()
	await expect(page.getByRole('button', { name: 'Compare series' })).toBeHidden()
	const unflagged = page.locator('.flag-filter').getByRole('button', { name: 'Unflagged' })
	await expect(unflagged.locator('.flag-filter__label')).toBeHidden()
	await expect(unflagged.locator('.flag-filter__count')).toHaveText('2')
	await expect(page.locator('.flag-filter').getByRole('button', { name: 'Picked' }).locator('.flag-filter__count')).toHaveText('0')
})

// spec: GRID-001.17
test('keeps Review rejects and Compare series in the toolbar on two rows from 900 px', async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 768 })
	await cullTwo(page)

	expect(await toolbarRows(page)).toBe(2)
	await expect(page.locator('.grid-toolbar [role="status"]')).toBeVisible()
	await expect(page.getByRole('button', { name: 'Review rejects' })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Compare series' })).toBeVisible()
})

test.describe('on an 11-inch touch tablet in portrait', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: TABLET_11_PORTRAIT })

	// spec: GRID-001.17
	test('fits the toolbar on two rows with the tasks in the More menu', async ({ page }, testInfo) => {
		await cullTwo(page)

		expect(await toolbarRows(page)).toBe(2)
		await expect(page.getByRole('button', { name: 'Review rejects' })).toBeHidden()
		await page.screenshot({ path: testInfo.outputPath('grid-tablet-11-portrait.png'), animations: 'disabled' })
	})

	// spec: GRID-003.19
	test('folds the filter panel when selection mode starts and closes it by Escape', async ({ page }, testInfo) => {
		await cullTwo(page)
		await page.getByRole('button', { name: /^Filters/ }).tap()
		await expect(page.locator('.filter-bar')).toBeVisible()

		await page.getByRole('button', { name: 'Select', exact: true }).tap()
		await expect(page.locator('.filter-bar')).toBeHidden()
		await page.getByRole('button', { name: /^Filters/ }).tap()
		await expect(page.locator('.filter-bar')).toBeVisible()
		await page.screenshot({ path: testInfo.outputPath('grid-tablet-11-select.png'), animations: 'disabled' })

		await page.keyboard.press('Escape')
		await expect(page.locator('.filter-bar')).toBeHidden()
		await expect(page.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')
	})
})

// spec: GRID-002.13
test('keeps the flag chips with their names and counts on a desktop', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await cullTwo(page)

	const unflagged = page.locator('.flag-filter').getByRole('button', { name: 'Unflagged' })
	await expect(unflagged.locator('.flag-filter__label')).toBeVisible()
	await expect(unflagged.locator('.flag-filter__count')).toBeVisible()
})

// spec: GRID-002.15
test('keeps the width of a flag chip when it is pressed, so its neighbours stay put', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await cullTwo(page)

	const rejected = page.locator('.flag-filter').getByRole('button', { name: 'Rejected' })
	await expect(rejected).toHaveAttribute('aria-pressed', 'false')
	const before = (await rejected.boundingBox())!.width
	await rejected.click()
	await expect(rejected).toHaveAttribute('aria-pressed', 'true')

	expect((await rejected.boundingBox())!.width).toBeCloseTo(before, 1)
})

// spec: GRID-001.18
test('closes the More menu when an item opens the settings dialog', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await cullTwo(page)

	await page.getByRole('button', { name: 'More', exact: true }).click()
	const size = page.getByRole('slider', { name: 'Thumbnail size' })
	await expect(size).toBeVisible()
	await page.getByRole('button', { name: 'Settings', exact: true }).click()

	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
	await expect(size).toBeHidden()
})

/** The toolbar's first row (its breadcrumbs), the navigation toggle's box and what sits at the toggle's centre. */
async function toggleGeometry(page: Page) {
	return page.evaluate(() => {
		const toggle = document.querySelector('.app-navigation-toggle')!.getBoundingClientRect()
		const toolbar = document.querySelector('.grid-toolbar__crumbs')!.getBoundingClientRect()
		const x = toggle.left + toggle.width / 2
		const y = toggle.top + toggle.height / 2
		const hit = document.elementFromPoint(x, y)
		return {
			toggleCentre: y,
			toolbarCentre: toolbar.top + toolbar.height / 2,
			hitIsToggle: !!hit?.closest('.app-navigation-toggle'),
			toggles: document.querySelectorAll('.app-navigation-toggle').length,
		}
	})
}

for (const [name, viewport] of [['desktop', DESKTOP], ['iPad', { width: 1024, height: 768 }]] as const) {
	// spec: APP-001.11
	test(`keeps one navigation toggle, centred in the toolbar row and opaque on hover on ${name}`, async ({ page }) => {
		await page.setViewportSize(viewport)
		await cullTwo(page)
		const toggle = page.locator('.app-navigation-toggle')
		for (const click of [false, true]) {
			if (click) {
				const expanded = await toggle.getAttribute('aria-expanded')
				await toggle.click()
				await expect(toggle).not.toHaveAttribute('aria-expanded', expanded!)
			}
			const geometry = await toggleGeometry(page)
			expect(geometry.toggles).toBe(1)
			expect(geometry.hitIsToggle).toBe(true)
			expect(Math.abs(geometry.toggleCentre - geometry.toolbarCentre)).toBeLessThanOrEqual(1)
			await toggle.hover()
			await expect(toggle).toHaveCSS('opacity', '1')
			await expect(toggle).not.toHaveCSS('background-color', /rgba|transparent/)
		}
	})
}
