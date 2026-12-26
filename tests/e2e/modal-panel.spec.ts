// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, cullFolder, openFolderPicker, openLoupe, viewStateSaved } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { WEBKIT } from './webkit.ts'

// The reference devices (docs/dev/plan.md Reference devices); the phone is below the 520 px sheet breakpoint.
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 900 } },
	'ipad-mini-portrait': { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
	'pixel-portrait': { viewport: { width: 427, height: 952 }, isMobile: true, hasTouch: true },
}
const CLOSE_PATHS = ['close button', 'Escape', 'backdrop'] as const
// A point on the backdrop: clear of a centred panel and above a bottom sheet's 24 px gap.
const BACKDROP = { x: 4, y: 4 }
const LIST_VIEWPORTS = [{ width: 744, height: 1133 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }, { width: 844, height: 390 }]
// A list that leaves room in the dialog, and one that scrolls in it.
const LIST_LENGTHS = [2, 60]

/** Closes `panel` by `path`, a tap where the device has touch, and checks it is gone. */
async function closeBy(page: Page, panel: Locator, path: typeof CLOSE_PATHS[number]) {
	// The panel closes only once its focus trap holds the focus, after its fade-in.
	await expect.poll(() => panel.evaluate((element) => element.contains(document.activeElement))).toBe(true)
	const touch = (await page.evaluate(() => navigator.maxTouchPoints)) > 0
	if (path === 'close button') {
		const button = panel.locator('.modal-container__close')
		await (touch ? button.tap() : button.click())
	} else if (path === 'Escape') {
		await page.keyboard.press('Escape')
	} else {
		await (touch ? page.touchscreen.tap(BACKDROP.x, BACKDROP.y) : page.mouse.click(BACKDROP.x, BACKDROP.y))
	}
	await expect(panel).toBeHidden()
}

/** Checks the panel is on screen, a bottom sheet below 520 px, and holds the page still. */
async function expectRendered(page: Page, panel: Locator) {
	const box = (await panel.locator('.modal-container').boundingBox())!
	const viewport = page.viewportSize()!
	expect(box.width).toBeGreaterThan(0)
	expect(box.y).toBeGreaterThanOrEqual(0)
	expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1)
	if (viewport.width <= 520) {
		expect(box.width).toBe(viewport.width)
		expect(Math.round(box.y + box.height)).toBe(viewport.height)
	}
	await expect(panel).toHaveAttribute('aria-modal', 'true')
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden')
}

/** Checks that the focus wraps at both ends of Choose folders, and leaves it on the close button. */
async function expectFocusWraps(page: Page, picker: Locator) {
	const close = picker.locator('.modal-container__close')
	await expect(picker.getByRole('switch', { name: /Include subfolders/ })).toBeFocused()
	// Stays on the ends: what lies between loads late, and a tooltip there would take the next Escape (APP-002.5).
	for (const [key, target] of [['Shift+Tab', close], ['Shift+Tab', picker.getByRole('button', { name: 'Choose', exact: true })], ['Tab', close]] as const) {
		await page.keyboard.press(key)
		await expect(target).toBeFocused()
	}
}

for (const [device, options] of Object.entries(DEVICES)) {
	test.describe(device, () => {
		test.use(options)

		for (const path of CLOSE_PATHS) {
			// spec: APP-001.23, APP-001.24, APP-001.6, LISTING-003.11 (focus return and wrap on the desktop)
			test(`closes Choose folders on its first opening by the ${path}`, async ({ page }) => {
				await page.goto('/index.php/apps/honeycomb/')
				const picker = await openFolderPicker(page)
				const opener = page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folder', exact: true })
				await expectRendered(page, picker)
				if (device === 'desktop') {
					await expectFocusWraps(page, picker)
				}

				await closeBy(page, picker, path)

				await expect(page.locator('.folders-home')).toBeVisible()
				expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden')
				if (device === 'desktop') {
					await expect(opener).toBeFocused()
				}
			})
		}

		// spec: APP-001.20, APP-001.23, APP-001.24
		for (const path of CLOSE_PATHS) {
			test(`closes the gesture guide by the ${path}`, async ({ page }) => {
				const loupe = await openLoupe(page, true)
				const guide = loupe.getByRole('dialog', { name: 'How to cull' })
				await expect(guide).toBeVisible()
				await expectRendered(page, guide)

				const saved = viewStateSaved(page)
				await closeBy(page, guide, path)
				await saved

				await expect(loupe.getByText('1 of 2')).toBeVisible()
			})

			test(`closes the tag entry by the ${path} and keeps it open on a click inside`, async ({ page }) => {
				await openLoupe(page)
				await page.keyboard.press('t')
				const entry = page.getByRole('dialog', { name: 'Tag entry' })
				await expect(entry).toBeVisible()
				await expectRendered(page, entry)
				await entry.getByRole('combobox', { name: 'Tag' }).click()
				await expect(entry).toBeVisible()

				await closeBy(page, entry, path)
			})
		}

		// spec: APP-001.23
		test('closes Keyboard shortcuts by every path and keeps it open on a click inside', async ({ page }) => {
			const folder = `Panel ${randomUUID().slice(0, 8)}`
			await page.goto('/index.php/apps/honeycomb/')
			await createFolder(page, folder)
			await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
			await cullFolder(page, folder)
			const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' })

			for (const path of CLOSE_PATHS) {
				await page.keyboard.press('Shift+?')
				await expect(sheet.getByRole('rowheader', { name: 'Flags' })).toBeVisible()
				await expectRendered(page, sheet)
				await sheet.getByRole('rowheader', { name: 'Flags' }).click()
				await expect(sheet).toBeVisible()

				await closeBy(page, sheet, path)
			}
		})
	})
}

// spec: APP-001.23
test(`closes Choose folders by every path on the project's own device ${WEBKIT}`, async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	for (const path of CLOSE_PATHS) {
		const picker = await openFolderPicker(page)
		await expectRendered(page, picker)

		await closeBy(page, picker, path)
	}
})

test.describe('on a 390 px phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

	// spec: APP-001.24
	test('keeps the Nextcloud header where it is while a bottom sheet is open', async ({ page }) => {
		await page.goto('/index.php/apps/honeycomb/')
		const header = page.locator('#header')
		await expect(header).toBeVisible()
		const before = (await header.boundingBox())!.y

		const picker = await openFolderPicker(page)
		await expectRendered(page, picker)

		expect((await header.boundingBox())!.y).toBe(before)
		expect(await page.evaluate(() => [window.scrollY, document.body.getBoundingClientRect().top])).toEqual([0, 0])
	})
})

/** The answer of the folder endpoint with `length` folders. */
function folderList(length: number) {
	return {
		folders: Array.from({ length }, (_, index) => ({ fileId: index + 1, name: `Folder ${index}`, path: `/Folder ${index}`, hasSubfolders: false, pictures: 1, picturesBelow: 1, picturesBelowApproximate: false, orphanedSidecars: 0, orphanedSidecarsBelow: 0 })),
	}
}

for (const viewport of LIST_VIEWPORTS) {
	test.describe(`Choose folders at ${viewport.width}x${viewport.height}`, () => {
		test.use({ viewport, isMobile: true, hasTouch: true })

		for (const length of LIST_LENGTHS) {
			// spec: LISTING-003.31
			test(`keeps its place when a list of ${length} folders arrives, so a tap on the close button closes it`, async ({ page }) => {
				await page.goto('/index.php/apps/honeycomb/')
				await appSettled(page)
				let answer = () => {}
				const held = new Promise<void>((resolve) => {
					answer = resolve
				})
				await page.route((url) => url.pathname.endsWith('/apps/honeycomb/api/v1/folders'), async (route) => {
					await held
					await route.fulfill({ json: folderList(length) })
				})
				const picker = await openFolderPicker(page)
				// The focus trap takes the focus after the fade-in, so the boxes are final.
				await expect(picker.getByRole('switch', { name: /Include subfolders/ })).toBeFocused()
				await expect(picker.getByRole('tree')).toHaveAttribute('aria-busy', 'true')
				const close = picker.locator('.modal-container__close')
				const boxes = () => Promise.all([picker.locator('.modal-container'), close, picker.getByRole('button', { name: 'Cancel', exact: true })].map((part) => part.boundingBox()))
				const before = await boxes()

				answer()
				await expect(picker.getByRole('treeitem')).toHaveCount(length)

				expect(await boxes()).toEqual(before)
				expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
				const point = before[1]!
				await page.touchscreen.tap(point.x + point.width / 2, point.y + point.height / 2)
				await expect(picker).toBeHidden()
			})
		}
	})
}
