// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, RAW, upload } from './files.ts'
import { WEBKIT } from './webkit.ts'

/** The hover delay of the tooltip (APP-002.1), run on the page's fake clock. */
const HOVER_MS = 400
const MIN_TARGET = 44
const SIZES = { phone: { width: 412, height: 915 }, tablet: { width: 820, height: 1180 } }
const PAIR_SENTENCE = 'Both files stay together; delete and move act on the pair.'
const JPG_SENTENCE = 'No RAW with this name; Keep RAW does not apply.'

/** Culls a folder with a pair and a JPEG only; returns the grid. */
async function cullMarkers(page: Page): Promise<Locator> {
	await page.clock.install()
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Markers ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.CR3`, RAW)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, folder)
	return page.getByRole('grid', { name: 'Photos' })
}

/** A point in the tile outside the open bubble, to tap on the photo itself. */
async function clearOf(tile: Locator, bubble: Locator) {
	const box = (await tile.boundingBox())!
	const shown = (await bubble.boundingBox())!
	const x = box.width - 6
	const y = box.height - 6
	expect(box.x + x > shown.x + shown.width || box.y + y > shown.y + shown.height).toBe(true)
	return { x, y }
}

const chipOf = (tile: Locator) => tile.locator('.photo-tile__kind')

/** The bubble's legend rows in bold. */
const boldRows = (bubble: Locator) => bubble.locator('.app-tooltip__current').allTextContents()

test.describe('on a desktop', () => {
	// spec: GRID-001.37, GRID-001.38
	test('hovering the marker shows the bubble with its title, sentence and legend after the delay', async ({ page }) => {
		const grid = await cullMarkers(page)
		const bubble = page.getByRole('tooltip')

		await chipOf(grid.getByRole('gridcell', { name: /^IMG_0001/ })).hover()
		await expect(bubble).toBeHidden()
		await page.clock.runFor(HOVER_MS)

		await expect(bubble).toBeVisible()
		await expect(bubble.locator('.app-tooltip__label')).toHaveText('JPEG + RAW pair')
		await expect(bubble).toContainText(PAIR_SENTENCE)
		await expect(bubble.locator('.app-tooltip__legend li')).toHaveCount(5)
		expect(await boldRows(bubble)).toEqual([expect.stringContaining('JPEG + RAW pair')])

		await chipOf(grid.getByRole('gridcell', { name: /^IMG_0002/ })).hover()
		await expect(bubble.locator('.app-tooltip__label')).toHaveText('JPEG only')
		expect(await boldRows(bubble)).toEqual([expect.stringContaining('JPEG only')])
		await page.keyboard.press('Escape')
		await expect(bubble).toBeHidden()
	})

	// spec: GRID-001.38, GRID-001.40
	test('keyboard focus on the tile shows the bubble below the marker, inside the frame', async ({ page }) => {
		const grid = await cullMarkers(page)
		const bubble = page.getByRole('tooltip')
		const tile = grid.getByRole('gridcell', { name: /^IMG_0002/ })

		await page.keyboard.press('Tab')
		await tile.focus()
		await page.keyboard.press('ArrowRight')
		await expect(tile).toBeFocused()

		await expect(bubble).toBeVisible()
		await expect(bubble.locator('.app-tooltip__label')).toHaveText('JPEG only')
		await expect(bubble).toContainText(JPG_SENTENCE)
		await expect(tile).toHaveAccessibleName(/JPG only/)
		const chip = (await chipOf(tile).boundingBox())!
		const box = (await bubble.boundingBox())!
		const view = page.viewportSize()!
		expect(box.y).toBeGreaterThanOrEqual(chip.y + chip.height)
		expect(box.x).toBeGreaterThanOrEqual(8)
		expect(box.x + box.width).toBeLessThanOrEqual(view.width - 8)
	})
})

for (const [size, viewport] of Object.entries(SIZES)) {
	test.describe(`on a ${size} without hover`, () => {
		test.use({ hasTouch: true })

		// spec: GRID-001.39
		test(`a tap on the marker opens the bubble and does not open the photo ${WEBKIT}`, async ({ page }) => {
			await page.setViewportSize(viewport)
			const grid = await cullMarkers(page)
			const bubble = page.getByRole('tooltip')
			const chip = chipOf(grid.getByRole('gridcell', { name: /^IMG_0001/ }))
			const target = (await chip.evaluate((element) => {
				const rect = element.getBoundingClientRect()
				const hit = getComputedStyle(element, '::after')
				return { width: rect.width + Number.parseFloat(hit.left) * -2, height: rect.height + Number.parseFloat(hit.top) * -2 }
			}))
			expect(target.width).toBeGreaterThanOrEqual(MIN_TARGET)
			expect(target.height).toBeGreaterThanOrEqual(MIN_TARGET)

			await chip.tap()

			await expect(bubble).toBeVisible()
			await expect(bubble.locator('.app-tooltip__label')).toHaveText('JPEG + RAW pair')
			await expect(page.getByRole('dialog', { name: 'Loupe' })).toBeHidden()
			await expect(grid.getByRole('gridcell', { name: /^IMG_0001/ })).toHaveAccessibleName('IMG_0001, JPG+CR3 pair, Series, photo 1 of 2')
			await chip.tap()
			await expect(bubble).toBeHidden()
			await expect(page.getByRole('dialog', { name: 'Loupe' })).toBeHidden()
		})

		// spec: GRID-001.39
		test(`a tap on the marker in selection mode does not select the photo ${WEBKIT}`, async ({ page }) => {
			await page.setViewportSize(viewport)
			const grid = await cullMarkers(page)
			await page.getByRole('button', { name: 'Select', exact: true }).click()
			const tile = grid.getByRole('gridcell', { name: /^IMG_0001/ })
			const bubble = page.getByRole('tooltip')

			await chipOf(tile).tap()

			await expect(bubble).toBeVisible()
			await expect(tile).toHaveAttribute('aria-selected', 'false')
			const other = grid.getByRole('gridcell', { name: /^IMG_0002/ })
			await other.tap({ position: await clearOf(other, bubble) })
			await expect(bubble).toBeHidden()
			await expect(tile).toHaveAttribute('aria-selected', 'false')
			await expect(other).toHaveAttribute('aria-selected', 'false')
			await other.tap()
			await expect(other).toHaveAttribute('aria-selected', 'true')
		})
	})
}
