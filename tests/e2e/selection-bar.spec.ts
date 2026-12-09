// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

/** Pixel 9 Pro in portrait. */
const PHONE = { width: 410, height: 914 }
/** iPad mini in portrait. */
const TABLET = { width: 744, height: 1133 }
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12
const FIRST_ROW = ['Move…', 'Delete…']
const DECISIONS = [/^Colour label/, /^Keep RAW/, /^Tags$/]
/** Follows the decisions, in their row where it fits, else in the next one. */
const SERIES = /^Series…$/

test.use({ hasTouch: true })

/** The vertical centre of a control. */
async function centre(locator: Locator): Promise<number> {
	const box = await locator.boundingBox()
	if (box === null) {
		throw new Error('control is not visible')
	}
	return box.y + box.height / 2
}

/** Culls a new folder of one JPEG and enters selection mode; returns the action bar. */
async function selecting(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Selection bar ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	return page.locator('.action-bar')
}

/** The centre of the flags, after checking that Move and Delete follow them in their row. */
async function firstRow(bar: Locator): Promise<number> {
	const flagGroup = bar.getByRole('group', { name: 'Flag' })
	const flags = await centre(flagGroup)
	const flagsEnd = (await flagGroup.boundingBox())!
	for (const name of FIRST_ROW) {
		const control = bar.getByRole('button', { name, exact: true })
		expect(Math.abs(await centre(control) - flags), name).toBeLessThan(ROW_TOLERANCE_PX)
		expect((await control.boundingBox())!.x, name).toBeGreaterThan(flagsEnd.x + flagsEnd.width)
	}
	return flags
}

// spec: GRID-003.18
test('marks a selected tile with a 3 px accent ring and a slight darkening', async ({ page }) => {
	await selecting(page)
	const tile = page.getByRole('gridcell')
	await expect(tile).toHaveCSS('outline-style', 'none')

	await tile.click()

	await expect(tile).toHaveAttribute('aria-selected', 'true')
	await expect(tile).toHaveCSS('outline-width', '3px')
	await expect(tile).toHaveCSS('outline-style', 'solid')
	const shade = await tile.evaluate((element) => getComputedStyle(element, '::after').backgroundColor)
	expect(shade).toBe('rgba(0, 0, 0, 0.18)')
})

// spec: GRID-003.14
test('puts the flags, Move and Delete first and the decisions in a second row on a tablet', async ({ page }) => {
	await page.setViewportSize(TABLET)
	const bar = await selecting(page)

	const first = await firstRow(bar)
	const second = await centre(bar.getByRole('group', { name: 'Rating' }))
	expect(second).toBeGreaterThan(first + ROW_TOLERANCE_PX)
	for (const name of DECISIONS) {
		expect(Math.abs(await centre(bar.getByRole('button', { name })) - second), String(name)).toBeLessThan(ROW_TOLERANCE_PX)
	}
	expect(await centre(bar.getByRole('button', { name: SERIES }))).toBeGreaterThan(second - ROW_TOLERANCE_PX)
})

// spec: GRID-003.14
test('puts the flags, Move and Delete first on a phone, the decisions below them', async ({ page }) => {
	await page.setViewportSize(PHONE)
	const bar = await selecting(page)

	const first = await firstRow(bar)
	expect(await centre(bar.getByRole('group', { name: 'Rating' }))).toBeGreaterThan(first + ROW_TOLERANCE_PX)
	for (const name of [...DECISIONS, SERIES, 'Download']) {
		expect(await centre(bar.getByRole('button', { name })), String(name)).toBeGreaterThan(first + ROW_TOLERANCE_PX)
	}
})
