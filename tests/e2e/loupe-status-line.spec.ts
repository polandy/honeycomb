// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { BAR_SETTINGS, E2E_SETTINGS, putSettings } from './cull.ts'
import { answerLookalikes, openFive } from './loupe-open.ts'

const PHONES = [{ width: 390, height: 844 }, { width: 412, height: 915 }, { width: 360, height: 740 }]
const PHONE_390 = { width: 390, height: 844 }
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
