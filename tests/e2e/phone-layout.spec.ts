// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, openLoupe, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { expectTouchTargets } from './touch-targets.ts'

/** Pixel 7 in portrait. */
const PHONE = { width: 412, height: 915 }
/** The narrowest phone the toolbar is laid out for (GRID-001.30). */
const SMALL_PHONE = { width: 390, height: 844 }
/** Two toolbar rows of 50 px (the chips) and their gap; a third row adds at least 18 px. */
const TOOLBAR_TWO_ROWS_MAX_PX = 112
/** Controls whose centres lie closer than this share a row. */
const ROW_TOLERANCE_PX = 12
/** The most a bar may take of a phone's height in select mode, leaving the grid its rows. */
const SELECT_HEADER_MAX_PX = 130
const SELECT_BAR_MAX_PX = 190
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_PHONE_SHOTS

test.use({ hasTouch: true, viewport: PHONE })

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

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
		await page.screenshot({ path: `${SHOTS_DIR}/${name}.png`, animations: 'disabled' })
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

// spec: GRID-001.30
test('keeps the cull toolbar to two rows on a 390 px phone with Mark done in the More menu', async ({ page }) => {
	await page.setViewportSize(SMALL_PHONE)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const root = `Phone toolbar ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await createFolder(page, `${root}/Trip`)
	await upload(page, `${root}/Trip/IMG_0001.jpg`, JPEG)
	await upload(page, `${root}/Trip/IMG_0002.jpg`, JPEG)
	await putSettings(page, { libraryRoots: [`/${root}`] })
	await page.reload()
	await page.locator('.folders-screen').getByRole('button', { name: 'Cull Trip' }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
	const toolbar = page.locator('.grid-toolbar')
	await expect(toolbar.locator('.save-state')).toHaveAttribute('data-settled', 'true')
	await shoot(page, 'cull-toolbar-390-light')
	await page.emulateMedia({ colorScheme: 'dark' })
	await shoot(page, 'cull-toolbar-390-dark')
	expect((await toolbar.boundingBox())!.height, 'toolbar height').toBeLessThanOrEqual(TOOLBAR_TWO_ROWS_MAX_PX)
	await expectOneRow(toolbar.locator('.grid-toolbar__row--view'), 'view row')
	await expectNoOverflow(page, toolbar, 'toolbar')
	await expectTouchTargets(toolbar, 'cull toolbar on a 390 px phone')
	await toolbar.getByRole('button', { name: 'More' }).click()
	await page.locator('[data-menu-mark-done]').click()
	await expect(page.locator('[data-done-badge]')).toHaveText(/^Done · \d{4}-\d{2}-\d{2}$/)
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

for (const device of [{ name: 'phone-360', width: 360, height: 800 }, { name: 'phone-412', width: 412, height: 915 }, { name: 'desktop', width: 1440, height: 900 }]) {
	// spec: SERIES-010.22, GRID-003.20
	test(`shows the word Compare in the selection bar only while two photos are selected at ${device.name}`, async ({ page }) => {
		await page.setViewportSize(device)
		const folder = await culling(page)
		await upload(page, `${folder}/IMG_0003.jpg`, JPEG)
		await cullFolder(page, folder)
		await expect(page.getByRole('gridcell')).toHaveCount(3)
		await page.getByRole('button', { name: 'Select', exact: true }).click()
		const bar = page.locator('.action-bar')
		const compare = bar.getByRole('button', { name: 'Compare', exact: true })
		const word = compare.locator('.button-vue__text')
		const wordShown = async () => (await word.boundingBox())!.width > 1
		const cells = page.getByRole('gridcell')
		await cells.nth(0).click()
		await expect(compare).toBeDisabled()
		expect(await wordShown() || device.width > 480, 'one selected: word only on a wide screen').toBe(device.width > 480)
		await cells.nth(1).click()
		await expect(compare).toBeEnabled()
		expect(await wordShown(), 'two selected: the word shows').toBe(true)
		expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page').toBeLessThanOrEqual(device.width)
		expect(await bar.evaluate((element) => element.scrollWidth - element.clientWidth), 'bar').toBeLessThanOrEqual(0)
		expect(await bar.evaluate((element) => Math.max(...[...element.children].map((child) => child.getBoundingClientRect().right))), 'children').toBeLessThanOrEqual(device.width)
		for (const control of await bar.getByRole('button').all()) {
			if (await control.isVisible()) {
				expect((await control.boundingBox())!.height, 'control height').toBeGreaterThanOrEqual(44)
			}
		}
		await shoot(page, `compare-two-selected-${device.name}-light`)
		await page.emulateMedia({ colorScheme: 'dark' })
		await shoot(page, `compare-two-selected-${device.name}-dark`)
		await cells.nth(2).click()
		await expect(compare).toBeDisabled()
		expect(await wordShown() || device.width > 480, 'three selected: word only on a wide screen').toBe(device.width > 480)
	})
}

// spec: SERIES-010.13
test('offers Compare 2 photos in the ⋯ menu while two photos are selected', async ({ page }) => {
	const folder = await culling(page)
	await cullFolder(page, folder)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await page.getByRole('gridcell').nth(0).click()
	await page.locator('.grid-toolbar').getByRole('button', { name: 'More', exact: true }).click()
	await expect(page.getByRole('button', { name: 'Compare 2 photos' })).toBeDisabled()
	await page.keyboard.press('Escape')
	await page.getByRole('gridcell').nth(1).click()
	await page.locator('.grid-toolbar').getByRole('button', { name: 'More', exact: true }).click()
	await page.getByRole('button', { name: 'Compare 2 photos' }).click()
	await expect(page.getByRole('dialog', { name: 'Compare 2 photos' })).toBeVisible()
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
