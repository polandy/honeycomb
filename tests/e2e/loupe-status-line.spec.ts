// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { BAR_SETTINGS, E2E_SETTINGS, putSettings } from './cull.ts'
import { answerLookalikes, openFive, shows } from './loupe-open.ts'

const PHONES = [{ width: 390, height: 844 }, { width: 412, height: 915 }, { width: 360, height: 740 }]
const PHONE_390 = { width: 390, height: 844 }
const TOAST_WINDOWS = {
	'with a mouse': [{ width: 1440, height: 900 }, { width: 1194, height: 834 }, { width: 820, height: 1180 }],
	'on a phone': [{ width: 412, height: 915 }, { width: 390, height: 844 }, { width: 360, height: 800 }],
}
const IPAD_LANDSCAPE = { width: 1180, height: 820 }
const ROW_HEIGHT = 44
const LINE_HEIGHT = 28
/** Photos hours apart, which the loupe leaves out of any series. */
const APART = ['09:00:00', '11:00:00', '13:00:00', '15:00:00', '17:00:00']
/** Photos of one burst, which the loupe groups into a series. */
/** Asserts that the name keeps 2.5 em and its end (LOUPE-001.29). */
async function expectNameRoom(loupe: Locator) {
	const name = loupe.locator('.loupe-title-row__name')
	const em = await name.evaluate((item) => Number.parseFloat(getComputedStyle(item).fontSize))
	expect((await name.boundingBox())!.width).toBeGreaterThanOrEqual(2.5 * em - 1)
	await expect(name.locator('.loupe-title-row__name-tail')).toBeInViewport({ ratio: 1 })
}

/** The flags text, or the label of its icons. */
const FLAGS = '0 rejected · 0 picked'
/** A phone this wide or narrower may fit the flags as icons beside the look-up chip. */
const NARROWEST_WORDS = 360
const BURST = ['10:05:00', '10:05:01', '10:05:02', '10:05:03', '10:05:04']

test.beforeEach(async ({ page }) => {
	await answerLookalikes(page)
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** The boxes of the header's visible items, which nothing may overlap or push out of the window. */
async function itemBoxes(header: Locator) {
	return header.evaluate((root) => [...root.querySelectorAll<HTMLElement>('button, h2, .file-kind-chip, .loupe-title-row__place, .loupe-title-row__flags, .save-state, .loupe-title-row__decided')]
		.filter((item) => item.offsetParent !== null || item.closest('.loupe-title-row__status') === null)
		.map((item) => item.getBoundingClientRect())
		.filter((box) => box.width > 0 && box.height > 0)
		.map(({ x, y, width, height }) => ({ x, y, width, height })))
}

function expectInside(boxes: Awaited<ReturnType<typeof itemBoxes>>, viewport: { width: number, height: number }) {
	for (const box of boxes) {
		expect(box.x).toBeGreaterThanOrEqual(0)
		expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
		expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
	}
}

function expectApart(boxes: Awaited<ReturnType<typeof itemBoxes>>) {
	for (const [at, a] of boxes.entries()) {
		for (const b of boxes.slice(at + 1)) {
			const overlap = a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
			// The place wraps its own count and flags, which are measured on their own.
			const nested = (a.x <= b.x && a.x + a.width >= b.x + b.width && a.y <= b.y && a.y + a.height >= b.y + b.height) || (b.x <= a.x && b.x + b.width >= a.x + a.width && b.y <= a.y && b.y + b.height >= a.y + a.height)
			expect(overlap && !nested, `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`).toBe(false)
		}
	}
}

for (const viewport of PHONES) {
	test.describe(`the loupe header on a ${viewport.width} x ${viewport.height} phone`, () => {
		test.use({ viewport, hasTouch: true })

		// spec: LOUPE-001.35, LOUPE-001.36, LOUPE-001.40, LOUPE-001.42
		test('is a 44 px control row over a 28 px status line, 72 px high, with nothing overlapping', async ({ page }) => {
			const loupe = await openFive(page, [], ['IMG_0001'])
			const header = loupe.locator('.loupe-title-row')
			const line = header.locator('.loupe-title-row__status')
			const top = (await header.boundingBox())!
			const lineBox = (await line.boundingBox())!
			expect(lineBox.y - top.y).toBe(ROW_HEIGHT)
			expect(lineBox.height).toBe(LINE_HEIGHT)
			expect(top.height).toBe(ROW_HEIGHT + LINE_HEIGHT)
			expect((await loupe.locator('.photo-loupe__main').boundingBox())!.y).toBe(ROW_HEIGHT + LINE_HEIGHT)
			// Close, the name, Zoom, Info and More share row 1; the chip, position, flags and save state share line 2.
			await expect(header.getByRole('button', { name: 'Close loupe' })).toBeVisible()
			await expect(header.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
			await expect(header.getByRole('button', { name: 'More' })).toBeVisible()
			await expect(line.locator('.file-kind-chip')).toBeVisible()
			await expect(line).toContainText('1 of 5')
			await expect(line.getByText(FLAGS).or(line.getByRole('img', { name: FLAGS }))).toBeVisible()
			await expect(line.locator('.save-state')).toContainText('Saved')
			const boxes = await itemBoxes(header)
			expectInside(boxes, viewport)
			expectApart(boxes)
		})

		// spec: LOUPE-001.36
		test('shows no file kind chip in a set without a RAW', async ({ page }) => {
			const loupe = await openFive(page, APART)
			await expect(loupe.locator('.loupe-title-row__status')).toBeVisible()
			await expect(loupe.locator('.loupe-title-row .file-kind-chip')).toHaveCount(0)
		})

		// spec: LOUPE-001.29
		test('shows the whole short name, at least 2.5 em of it', async ({ page }) => {
			const loupe = await openFive(page, APART)
			await expect(loupe.locator('.loupe-title-row__series')).toHaveCount(0)
			await expectNameRoom(loupe)
		})

		// spec: LOUPE-001.29
		test('keeps that room for the name beside a series chip', async ({ page }) => {
			const loupe = await openFive(page, BURST)
			await expect(loupe.locator('.loupe-title-row__series')).toBeVisible()
			await expectNameRoom(loupe)
			const boxes = await itemBoxes(loupe.locator('.loupe-title-row'))
			expectInside(boxes, viewport)
			expectApart(boxes)
		})

		// spec: LOUPE-001.40
		test('falls back from the words to icons on a narrow line, never cutting the position', async ({ page }, testInfo) => {
			const loupe = await openFive(page, [], ['IMG_0001'])
			const line = loupe.locator('.loupe-title-row__status')
			const count = line.locator('.loupe-title-row__count')
			const clipped = (item: Locator) => item.evaluate((node) => node.scrollWidth > node.clientWidth)
			expect(await clipped(count)).toBe(false)
			expect(await clipped(line)).toBe(false)
			// The look-up chip takes line 2's last 40 px, so a 360 px line may show the flags as icons already.
			if (viewport.width > NARROWEST_WORDS) {
				await expect(line).toHaveAttribute('data-fit', 'words')
			}
			// Narrowing the window by hand leaves the words for the icons, which the line follows without a cut.
			await page.setViewportSize({ width: 300, height: viewport.height })
			await expect(line).not.toHaveAttribute('data-fit', 'words')
			await page.screenshot({ path: testInfo.outputPath('loupe-header-300-icons.png'), clip: { x: 0, y: 0, width: 300, height: 200 } })
			expect(await clipped(count)).toBe(false)
			expect(await clipped(line)).toBe(false)
			await expect(line.locator('.save-state')).toHaveAttribute('data-tip', 'All saved')
		})
	})
}

for (const scheme of ['light', 'dark'] as const) {
	test.describe(`the loupe header in the ${scheme} theme`, () => {
		test.use({ viewport: PHONE_390, hasTouch: true, colorScheme: scheme })

		// spec: LOUPE-001.35
		test(`stays dark and shows both lines, screenshot for the PR (${scheme})`, async ({ page }, testInfo) => {
			const loupe = await openFive(page, BURST, ['IMG_0001'])
			const header = loupe.locator('.loupe-title-row')
			const background = await loupe.evaluate((item) => getComputedStyle(item).backgroundColor)
			const [red, green, blue] = background.match(/\d+/g)!.map(Number)
			expect(Math.max(red!, green!, blue!)).toBeLessThan(96)
			await page.screenshot({ path: testInfo.outputPath(`loupe-header-390-${scheme}.png`), clip: { x: 0, y: 0, width: 390, height: 260 } })
			await expect(header.locator('.loupe-title-row__status')).toBeVisible()
		})
	})
}

test.describe('the loupe header on an iPad in landscape', () => {
	test.use({ viewport: IPAD_LANDSCAPE, hasTouch: true })

	// spec: LOUPE-001.35, LOUPE-001.42
	test('has no line 2, its status items in the one 44 px row', async ({ page }, testInfo) => {
		const loupe = await openFive(page, [], ['IMG_0001'])
		const header = loupe.locator('.loupe-title-row')
		await expect(header.locator('.loupe-title-row__status')).toHaveCSS('display', 'contents')
		expect((await header.boundingBox())!.height).toBe(ROW_HEIGHT)
		await expect(header.getByRole('button', { name: 'Close loupe' })).toBeVisible()
		await expect(header).toContainText('1 of 5')
		await expect(header.locator('.file-kind-chip')).toBeVisible()
		const boxes = await itemBoxes(header)
		expectInside(boxes, IPAD_LANDSCAPE)
		expectApart(boxes)
		await page.screenshot({ path: testInfo.outputPath('loupe-header-1180.png'), clip: { x: 0, y: 0, width: 1180, height: 200 } })
	})
})

/** Rates a photo and rejects the next, the rating's toast held on screen by a press on it (APP-001.13). */
async function rateThenReject(page: Page, loupe: Locator): Promise<Locator> {
	// The first reject's hint is a toast of its own, which the rating's then replaces.
	await page.keyboard.press('x')
	await shows(loupe, 'IMG_0002')
	await page.keyboard.press('4')
	const toast = page.locator('.undo-toast[role="status"]')
	await expect(toast).toContainText('Rated IMG_0002')
	await toast.dispatchEvent('pointerdown')
	await page.keyboard.press('ArrowRight')
	await shows(loupe, 'IMG_0003')
	await page.keyboard.press('x')
	await expect(loupe.locator('.loupe-status-line__pill')).toContainText('Rejected IMG_0003')
	await expect(toast).toContainText('Rated IMG_0002')
	return toast
}

/** Toast and pill are apart and inside the window, *Undo* is on top, and nothing scrolls sideways. */
async function expectToastClear(page: Page, loupe: Locator, toast: Locator) {
	const { width, height } = page.viewportSize()!
	const size = `at ${width} x ${height}`
	const pill = loupe.locator('.loupe-status-line__pill')
	// Both places are plain CSS, which the resize has applied by the time the boxes are read.
	const [a, b] = [(await toast.boundingBox())!, (await pill.boundingBox())!]
	const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
	expect(overlaps, `toast ${JSON.stringify(a)} over pill ${JSON.stringify(b)} ${size}`).toBe(false)
	for (const box of [a, b]) {
		expect(box.x, size).toBeGreaterThanOrEqual(0)
		expect(box.y, size).toBeGreaterThanOrEqual(0)
		expect(box.x + box.width, size).toBeLessThanOrEqual(width)
		expect(box.y + box.height, size).toBeLessThanOrEqual(height)
	}
	await toast.getByRole('button', { name: 'Undo' }).click({ trial: true })
	expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), size).toBeLessThanOrEqual(0)
	// Allowed past the window: the filmstrip scrolls (LOUPE-001.19) and the stage's track holds the neighbours.
	const past = await loupe.evaluate((root) => [...root.querySelectorAll('*')]
		.filter((element) => !element.closest('.loupe-filmstrip__strip, .loupe-stage__track') && element.getClientRects().length > 0 && element.getBoundingClientRect().right > window.innerWidth + 0.5)
		.map((element) => `${element.tagName}.${element.getAttribute('class')}`))
	expect(past, `elements past the viewport ${size}`).toEqual([])
}

for (const [kind, viewports] of Object.entries(TOAST_WINDOWS)) {
	for (const filmstripPinned of [false, true]) {
		test.describe(`the undo toast ${kind}, the filmstrip ${filmstripPinned ? 'pinned and the info panel open' : 'over the photo'}`, () => {
			test.use({ viewport: viewports[0]!, hasTouch: kind === 'on a phone' })

			// spec: LOUPE-002.36
			test('stays clear of the status line, its Undo in reach', async ({ page }, testInfo) => {
				await putSettings(page, { ...BAR_SETTINGS, filmstripPinned })
				const loupe = await openFive(page, APART)
				const toast = await rateThenReject(page, loupe)
				if (filmstripPinned) {
					await page.keyboard.press('i')
					await expect(loupe.locator('.loupe-info')).toBeVisible()
				}
				for (const viewport of viewports) {
					await page.setViewportSize(viewport)
					// A turn from the side panel to the sheet closes it (LOUPE-001.50).
					if (filmstripPinned && kind === 'with a mouse' && viewport.height > viewport.width) {
						await page.keyboard.press('i')
						await expect(loupe.locator('.loupe-info')).toBeVisible()
					}
					await expectToastClear(page, loupe, toast)
					await page.screenshot({ path: testInfo.outputPath(`toast-${viewport.width}.png`) })
				}
				if (kind === 'with a mouse') {
					await page.setViewportSize(viewports[0]!)
					// A real click would release the press that holds the toast.
					await loupe.getByRole('button', { name: 'Toggle Nextcloud navigation' }).dispatchEvent('click')
					await expect(loupe).toHaveClass(/photo-loupe--below-header/)
					await expectToastClear(page, loupe, toast)
				}
			})
		})
	}
}

test.describe('a narrow window with a mouse', () => {
	test.use({ viewport: { width: 412, height: 915 }, hasTouch: false })

	// spec: LOUPE-002.36
	test('keeps every button of the loupe bar inside the window', async ({ page }) => {
		const loupe = await openFive(page, APART)
		const buttons = loupe.locator('.loupe-bar button')
		await expect(buttons).toHaveCount(3)
		for (const button of await buttons.all()) {
			const box = (await button.boundingBox())!
			expect(box.x).toBeGreaterThanOrEqual(0)
			expect(box.x + box.width).toBeLessThanOrEqual(412)
		}
	})
})

// spec: LOUPE-002.36
test('leaves the toast at the loupe\'s top place while Edit covers the status line', async ({ page }) => {
	await openFive(page, APART)
	await page.keyboard.press('4')
	const toast = page.locator('.undo-toast[role="status"]')
	await expect(toast).toContainText('Rated IMG_0001')
	await toast.dispatchEvent('pointerdown')
	const below = (await toast.boundingBox())!.y
	await page.keyboard.press('Shift+E')
	await expect(page.locator('.edit-screen')).toBeVisible()
	await expect(page.locator('.photo-loupe')).toHaveAttribute('inert')
	expect((await toast.boundingBox())!.y).toBeLessThan(below)
})
