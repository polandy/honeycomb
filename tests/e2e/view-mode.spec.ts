// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { openNavigation, switchView } from './view-switch.ts'

/** The reference phone and the reference desktop. */
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1920, height: 1080 } },
	phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
/** The widths at which no touched page may scroll sideways. */
const NARROW = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]
/** The reference tablet, portrait. */
const TABLET = { width: 744, height: 1133 }
/** Photos enough for the grid to scroll several screens on a phone. */
const PHOTOS = 45

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** Photos where the test needs no scrolling. */
const FEW = 3

/** Uploads a folder of `count` photos and culls it. */
async function cullMany(page: Page, count: number): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await skipGestureGuide(page)
	const folder = `Mode ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (let photo = 1; photo <= count; photo++) {
		await upload(page, `${folder}/IMG_${String(photo).padStart(4, '0')}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first()).toBeVisible()
	return folder
}

/** Marks the gesture guide as seen, so it takes no key in the loupe; the view state is the admin's, shared by every test. */
async function skipGestureGuide(page: Page) {
	const stored = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { data: { viewState: { gesture_guide_seen: true, series_hint_seen: true, info_panel_open: false } }, headers: await apiHeaders(page) })
	expect(stored.status(), await stored.text()).toBe(200)
}

/** Asserts that neither the page scrolls sideways nor the toolbar and mode label leave the viewport. */
async function expectNothingPastTheViewport(page: Page) {
	const past = await page.evaluate(() => {
		const width = document.documentElement.clientWidth
		const outside = [...document.querySelectorAll('.grid-toolbar *, .mode-label, .photo-loupe__top *')].filter((element) => {
			const box = element.getBoundingClientRect()
			// Allowed past the edge: a long folder name, which its button cuts off with an ellipsis.
			return box.width > 0 && box.right > width + 0.5 && !element.matches('.grid-toolbar__folder-button [translate="no"]')
		}).map((element) => `${element.tagName}.${String(element.className)} in ${String(element.parentElement?.className)} ${Math.round(element.getBoundingClientRect().right)}`)
		return { scroll: document.documentElement.scrollWidth - width, outside }
	})
	expect(past.scroll).toBeLessThanOrEqual(0)
	expect(past.outside).toEqual([])
}

/** The width of the label's short form, the icon alone. */
const SHORT_WIDTH = 34

/** Asserts the label's form: the icon alone, or its words in the flow beside it. */
async function expectShortLabel(label: Locator, short: boolean) {
	await expect(label.locator('.mode-label__word')).toHaveCSS('position', short ? 'absolute' : 'static')
	if (short) {
		await expect(label).toHaveCSS('width', `${SHORT_WIDTH}px`)
	}
}

const current = (page: Page) => page.locator('#app-navigation-vue [aria-current="page"]')

for (const [device, options] of Object.entries(DEVICES)) {
	test.describe(device, () => {
		test.use(options)

		// spec: BROWSE-002.2, BROWSE-002.15, KEYS-001.21
		test('switches in place by entry and V, keeping folder, photo and scroll', async ({ page }, testInfo) => {
			await cullMany(page, PHOTOS)
			const grid = page.getByRole('grid', { name: 'Photos' })
			const scroller = page.locator('.photo-grid__scroller')
			const label = page.locator('.grid-toolbar .mode-label')
			await expect(label).toContainText('Cull')
			await expectShortLabel(label, device === 'phone')
			await page.screenshot({ path: testInfo.outputPath(`grid-${device}.png`) })
			const toggle = await page.locator('.app-navigation-toggle').boundingBox()
			if (device === 'phone') {
				expect((await label.boundingBox())!.x).toBeGreaterThanOrEqual(toggle!.x + toggle!.width)
				await expect(page.locator('.grid-toolbar__folder-button .button-vue__icon')).toBeHidden()
			}
			await grid.getByRole('gridcell', { name: /^IMG_0001,/ }).focus()
			await page.keyboard.press('End')
			const last = grid.getByRole('gridcell', { name: /^IMG_0045,/ })
			await expect(last).toBeFocused()
			const top = await scroller.evaluate((element) => element.scrollTop)
			expect(top).toBeGreaterThan(0)

			await page.keyboard.press('v')

			await expect(page.getByText('Browse view: every photo, stays on the photo')).toBeVisible()
			await expect(label).toContainText('Browse')
			await expect(last).toBeFocused()
			expect(await scroller.evaluate((element) => element.scrollTop)).toBe(top)

			await switchView(page, 'Cull')

			await expect(label).toContainText('Cull')
			await expect(last).toHaveAttribute('tabindex', '0')
			expect(await scroller.evaluate((element) => element.scrollTop)).toBe(top)
			await openNavigation(page)
			await expect(current(page)).toHaveText(/^Cull/)
			await page.screenshot({ path: testInfo.outputPath(`navigation-${device}.png`) })
		})

		// spec: BROWSE-002.14
		test('opens the newest cull and the Browse position from Folders and from Statistics', async ({ page }) => {
			const folder = await cullMany(page, FEW)
			await putSettings(page, { ...E2E_SETTINGS, libraryRoots: [`/${folder}`] })
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			const grid = page.getByRole('grid', { name: 'Photos' })
			await grid.getByRole('gridcell', { name: /^IMG_0001,/ }).focus()
			await page.keyboard.press('Enter')
			await expect(loupe).toBeVisible()
			const positionSaved = page.waitForResponse((response) => response.url().includes('/api/v1/positions') && response.request().method() === 'PUT' && response.ok())
			await page.keyboard.press('p')
			await page.keyboard.press('g')
			await expect(loupe).toHaveCount(0)
			await positionSaved
			await expect(page.locator('#content-vue[data-writes-pending]')).toHaveCount(0)

			await page.goto('/index.php/apps/honeycomb/statistics')
			await switchView(page, 'Cull')
			await appSettled(page)

			await expect(loupe).toBeVisible()
			await expect(loupe.locator('.mode-label')).toContainText('Cull')
			await page.keyboard.press('g')
			await expect(loupe).toHaveCount(0)
			await openNavigation(page)
			await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folders', exact: true }).click()
			await expect(current(page).filter({ hasText: /^(Browse|Cull)/ })).toHaveCount(0)
			await switchView(page, 'Browse')

			await expect(page.locator('.grid-toolbar .mode-label')).toContainText('Browse')

			await openNavigation(page)
			await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folders', exact: true }).click()
			await switchView(page, 'Cull')

			await expect(loupe).toBeVisible()
			await expect(page.locator('.mode-label', { hasText: 'Cull' }).first()).toBeAttached()
		})

		// spec: BROWSE-002.17, BROWSE-002.18, KEYS-001.21
		test('keeps the mode label in the loupe, where V and More switch the view', async ({ page }, testInfo) => {
			await cullMany(page, FEW)
			await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0002,/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			const label = loupe.locator('.mode-label')
			await expect(label).toContainText(`Cull · 0/${FEW}`)
			await expectShortLabel(label, device === 'phone')
			await page.screenshot({ path: testInfo.outputPath(`loupe-cull-${device}.png`) })
			await expectNothingPastTheViewport(page)

			await page.keyboard.press('v')
			await expect(label).toHaveText('Browse')
			await expect(loupe).toContainText('IMG_0002')

			await loupe.getByRole('button', { name: 'More', exact: true }).click()
			await page.getByRole('menuitem', { name: 'Switch to Cull view' }).click()

			await expect(label).toContainText('Cull')
			await expect(loupe).toContainText('IMG_0002')
			await page.screenshot({ path: testInfo.outputPath(`loupe-${device}.png`) })
			if (device === 'phone') {
				await page.setViewportSize(TABLET)
				await expectShortLabel(label, true)
				await expectNothingPastTheViewport(page)
				await page.screenshot({ path: testInfo.outputPath('loupe-tablet.png') })
			}
		})
	})
}

test.describe('narrow', () => {
	test.use(DEVICES.phone!)

	// spec: BROWSE-002.18
	test('shows the icon alone, its bubble on a tap, and nothing over the photos while the bar is hidden', async ({ page }, testInfo) => {
		await cullMany(page, PHOTOS)
		const label = page.locator('.grid-toolbar .mode-label')
		await expectShortLabel(label, true)

		await label.tap()

		const bubble = page.getByRole('tooltip')
		await expect(bubble).toContainText(`Cull view · 0 of ${PHOTOS} decided`)
		await page.screenshot({ path: testInfo.outputPath('mode-bubble-phone.png') })
		await label.tap()
		await expect(bubble).toBeHidden()

		await page.locator('.photo-grid__scroller').evaluate((element) => {
			element.scrollTop = 400
		})
		await expect(page.locator('.grid-screen__bar')).toHaveClass(/grid-screen__bar--hidden/)
		await expect(label).not.toBeInViewport()
		await expect(page.locator('.mode-label')).toHaveCount(1)

		await page.locator('.photo-grid__scroller').evaluate((element) => {
			element.scrollTop = 0
		})
		for (const viewport of NARROW) {
			await page.setViewportSize(viewport)
			await expect(label).toBeVisible()
			await expectNothingPastTheViewport(page)
		}
	})
})
