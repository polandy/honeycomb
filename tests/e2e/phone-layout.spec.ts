// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, openLoupe } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

/** Pixel 7 in portrait. */
const PHONE = { width: 412, height: 915 }
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12
/** The most a bar may take of a phone's height in select mode, leaving the grid its rows. */
const SELECT_HEADER_MAX_PX = 130
const SELECT_BAR_MAX_PX = 190
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_PHONE_SHOTS

test.use({ hasTouch: true, viewport: PHONE })

/** How many rows the visible children of a bar fill. */
async function rowsOf(bar: Locator): Promise<number> {
	// A `display: contents` wrapper, such as a toolbar row on a phone, lays its children out in the bar itself.
	const centres = await bar.evaluate((element) => [...element.children]
		.flatMap((child) => (getComputedStyle(child).display === 'contents' ? [...child.children] : [child]))
		.filter((child) => {
			const box = child.getBoundingClientRect()
			return box.width > 0 && box.height > 0 && getComputedStyle(child).position !== 'absolute'
		})
		.map((child) => {
			const box = child.getBoundingClientRect()
			return box.top + box.height / 2
		}))
	expect(centres.length).toBeGreaterThan(1)
	const rows: number[] = []
	for (const centre of centres.sort((a, b) => a - b)) {
		if (rows.length === 0 || centre - rows[rows.length - 1]! >= ROW_TOLERANCE_PX) {
			rows.push(centre)
		}
	}
	return rows.length
}

/** A bar whose children share one row. */
async function expectOneRow(bar: Locator, what: string): Promise<void> {
	expect(await rowsOf(bar), what).toBe(1)
}

/** Neither the page nor the bar scrolls sideways, and nothing in the bar leaves the viewport. */
async function expectNoOverflow(page: Page, bar: Locator, what: string): Promise<void> {
	expect(await page.evaluate(() => document.documentElement.scrollWidth), `${what}: page`).toBeLessThanOrEqual(PHONE.width)
	expect(await bar.evaluate((element) => element.scrollWidth - element.clientWidth), `${what}: bar`).toBeLessThanOrEqual(0)
	const right = await bar.evaluate((element) => Math.max(...[...element.children].map((child) => child.getBoundingClientRect().right)))
	expect(right, `${what}: children`).toBeLessThanOrEqual(PHONE.width)
}

/** Saves a screenshot for the PR description when `HONEYCOMB_PHONE_SHOTS` names a folder. */
async function shoot(page: Page, name: string): Promise<void> {
	if (SHOTS_DIR !== undefined) {
		await page.screenshot({ path: `${SHOTS_DIR}/${name}.png` })
	}
}

/** Culls a new folder of two JPEGs; returns its name. */
async function culling(page: Page): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Phone layout ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	return folder
}

// spec: GRID-001.30
test('keeps the cull toolbar to two rows on a phone', async ({ page }) => {
	const folder = await culling(page)
	await cullFolder(page, folder)
	const toolbar = page.locator('.grid-toolbar')
	await expect(toolbar).toBeVisible()
	await shoot(page, 'cull-toolbar')
	expect(await rowsOf(toolbar), 'toolbar rows').toBeLessThanOrEqual(2)
	await expectNoOverflow(page, toolbar, 'toolbar')
	for (const name of ['Filters', 'Select', 'More']) {
		await expect(toolbar.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible()
	}
})

// spec: GRID-003.20
test('keeps select mode compact on a phone, every action reachable', async ({ page }) => {
	const folder = await culling(page)
	await cullFolder(page, folder)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	const toolbar = page.locator('.grid-toolbar')
	const selection = page.locator('.selection-row')
	const bar = page.locator('.action-bar')
	await shoot(page, 'select-mode')
	await expectOneRow(selection, 'selection row')
	await expectNoOverflow(page, selection, 'selection row')
	await expectNoOverflow(page, bar, 'action bar')
	expect(await rowsOf(toolbar), 'header rows').toBeLessThanOrEqual(2)
	expect((await toolbar.boundingBox())!.height, 'header').toBeLessThanOrEqual(SELECT_HEADER_MAX_PX)
	expect((await bar.boundingBox())!.height, 'action bar').toBeLessThanOrEqual(SELECT_BAR_MAX_PX)
	for (const name of ['Done', 'None']) {
		await expect(selection.getByRole('button', { name, exact: true })).toBeVisible()
	}
	await page.getByRole('gridcell').first().click()
	for (const name of ['Download', 'Move…', 'Delete…', 'Tags']) {
		await expect(bar.getByRole('button', { name, exact: true })).toBeVisible()
	}
	await expect(bar.getByRole('group', { name: 'Flag' })).toBeVisible()
	const count = selection.locator('.selection-row__count')
	await expect(count).toHaveText('1 selected')
	expect(await count.evaluate((element) => element.scrollWidth - element.clientWidth), 'count is not cut').toBeLessThanOrEqual(0)
	for (const name of ['Select all (filtered)', 'None', 'Done']) {
		const button = selection.getByRole('button', { name, exact: true })
		expect(await button.evaluate((element) => element.scrollWidth - element.clientWidth), `${name} is not cut`).toBeLessThanOrEqual(0)
	}
	await shoot(page, 'select-mode-selected')
})

// spec: LOUPE-001.35
test('keeps the loupe header on one row on a phone, every action reachable', async ({ page }) => {
	const loupe = await openLoupe(page)
	const header = loupe.locator('.loupe-title-row')
	await shoot(page, 'loupe-header')
	await expectOneRow(header, 'loupe header')
	await expectNoOverflow(page, header, 'loupe header')
	await expect(header.getByRole('button', { name: 'Close loupe' })).toBeVisible()
	const more = header.getByRole('button', { name: 'More' })
	await expect(more).toBeVisible()
	await more.click()
	await expect(page.getByRole('menuitemcheckbox', { name: 'Nextcloud navigation' })).toBeVisible()
	await shoot(page, 'loupe-more')
})
