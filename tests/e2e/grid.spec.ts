// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { openFolderPicker } from './cull.ts'
import { createFolder, JPEG, pickLabel, RAW, upload } from './files.ts'
import { WEBKIT } from './webkit.ts'

/** A folder name no earlier run left behind. */
const uniqueFolder = (prefix: string) => `${prefix} ${randomUUID().slice(0, 8)}`

/** The folder picker, opened from the navigation on a fresh page. */
async function openPicker(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	return openFolderPicker(page)
}

// spec: GRID-001.4, GRID-001.12, LISTING-003.12
test('culls a ticked folder in a grid of pairs and singles', { tag: WEBKIT }, async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = uniqueFolder('Grid')
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.NEF`, RAW)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)

	const picker = await openPicker(page)
	await picker.getByRole('treeitem', { name: folder }).click()
	await expect(picker.getByText('2 photos in 1 folder')).toBeVisible()
	await picker.getByRole('button', { name: `Cull ${folder}` }).click()

	await expect(picker).toBeHidden()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell', { name: 'IMG_0001, JPG+NEF' })).toBeVisible()
	await expect(grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' })).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await expect(grid.locator('.skeleton-tile')).toHaveCount(0)
})

// spec: GRID-001.9, LISTING-003.7, LISTING-003.12
test('culls a folder with its subfolders and groups the grid by folder', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = uniqueFolder('Trip')
	await createFolder(page, folder)
	await createFolder(page, `${folder}/Day 2`)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/Day 2/IMG_0002.jpg`, JPEG)

	const picker = await openPicker(page)
	await picker.getByRole('treeitem', { name: folder }).click()
	await picker.getByText('Include subfolders', { exact: true }).click()
	await expect(picker.getByRole('switch', { name: 'Include subfolders' })).toBeChecked()
	await expect(picker.getByText('2 photos in 2 folders')).toBeVisible()
	await picker.getByRole('button', { name: 'Cull 2 folders' }).click()

	await expect(picker).toBeHidden()
	await page.getByRole('button', { name: 'More' }).click()
	await page.getByText('Group by folder', { exact: true }).click()
	await expect(page.getByRole('checkbox', { name: 'Group by folder' })).toBeChecked()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('rowheader', { name: folder })).toBeVisible()
	await expect(grid.getByRole('rowheader', { name: 'Day 2' })).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
})

// spec: GRID-002.1
test('hides a rejected photo by default and shows it under Rejected', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = uniqueFolder('Scope')
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, pickLabel(1))
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)

	const picker = await openPicker(page)
	await picker.getByRole('treeitem', { name: folder }).click()
	await picker.getByRole('button', { name: `Cull ${folder}` }).click()

	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' })).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	await expect(page.locator('#app-content-vue').getByText('1 of 2 photos decided · 1 photo shown')).toBeVisible()
	await page.locator('.flag-filter').getByRole('button', { name: 'Rejected', exact: true }).click()
	await expect(grid.getByRole('gridcell', { name: 'IMG_0001, JPG only' })).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await expect(page.locator('#app-content-vue').getByText('1 of 2 photos decided')).toBeVisible()
})

// spec: GRID-002.2, GRID-002.7, GRID-002.12
test('combines the flag chips at iPad width and shares them with the filter bar', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 820, height: 1180 })
	await page.goto('/index.php/apps/honeycomb/')
	const folder = uniqueFolder('Chips')
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg.xmp`, pickLabel(3))
	await upload(page, `${folder}/IMG_0003.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0003.jpg.xmp`, pickLabel(1))

	const picker = await openPicker(page)
	await picker.getByRole('treeitem', { name: folder }).click()
	await picker.getByRole('button', { name: `Cull ${folder}` }).click()

	const chips = page.locator('.flag-filter')
	const chip = (name: string) => chips.getByRole('button', { name, exact: true })
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(chip('Picked')).toHaveAttribute('aria-pressed', 'true')
	await expect(chip('Unflagged')).toHaveAttribute('aria-pressed', 'true')
	await expect(chip('Rejected')).toHaveAttribute('aria-pressed', 'false')
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	const count = page.locator('.cull-progress__count')
	await expect(count).toHaveText('2 of 3 photos decided · 2 photos shown')
	await chips.screenshot({ path: testInfo.outputPath('flag-filter-default.png') })

	await chip('Unflagged').click()
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	await expect(count).toHaveText('2 of 3 photos decided · 1 photo shown')
	await chip('Rejected').click()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await expect(count).toHaveText('2 of 3 photos decided · 2 photos shown')
	await expect(grid.getByRole('gridcell', { name: 'IMG_0001, JPG only' })).toHaveCount(0)
	await chips.screenshot({ path: testInfo.outputPath('flag-filter-picked-rejected.png') })

	await page.getByRole('button', { name: /Filter/ }).first().click()
	const flagGroup = page.locator('.filter-bar').getByRole('group', { name: 'Flag' })
	await expect(flagGroup.getByRole('button', { name: 'Rejected' })).toHaveAttribute('aria-pressed', 'true')
	await expect(flagGroup.getByRole('button', { name: 'Unflagged' })).toHaveAttribute('aria-pressed', 'false')

	await chip('Picked').click()
	await chip('Rejected').click()
	await expect(grid.getByRole('gridcell')).toHaveCount(3)
	await expect(count).toHaveText('2 of 3 photos decided')
	await page.screenshot({ path: testInfo.outputPath('flag-filter-ipad.png') })
	await page.setViewportSize({ width: 1180, height: 820 })
	await expect(count).toHaveText('2 of 3 photos decided')
	await page.screenshot({ path: testInfo.outputPath('flag-filter-ipad-landscape.png') })
})

// spec: GRID-003.5
test('rates and rejects selected photos and keeps the decisions over a reload', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = uniqueFolder('Select')
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.NEF`, RAW)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	const cull = async () => {
		const picker = await openPicker(page)
		await picker.getByRole('treeitem', { name: folder }).click()
		await picker.getByRole('button', { name: `Cull ${folder}` }).click()
		await expect(picker).toBeHidden()
		return page.getByRole('grid', { name: 'Photos' })
	}

	const grid = await cull()
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0001, JPG+NEF' }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' }).click()
	await expect(page.getByText('2 selected')).toBeVisible()
	await page.getByRole('button', { name: 'Rate 3 stars' }).click()
	await page.getByRole('button', { name: 'Keep RAW', exact: true }).click()
	await grid.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	await expect(page.getByText('1 selected')).toBeVisible()
	// The flag is saved to the database, so the reload lists the rejection (XMP-003.37).
	const rejected = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT' && response.request().postDataJSON().flags.some((row: { flag: string }) => row.flag === 'rejected') && response.ok())
	await page.getByRole('button', { name: 'Reject', exact: true }).click()
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	await rejected

	await page.reload()
	const again = await cull()
	await expect(again.getByRole('gridcell', { name: 'IMG_0001, JPG+NEF, 3 stars, Keep RAW' })).toBeVisible()
	await expect(again.getByRole('gridcell')).toHaveCount(1)
})

// spec: GRID-001.14
test('colours a toolbar count badge only while its button is pressed', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = uniqueFolder('Badges')
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	const picker = await openPicker(page)
	await picker.getByRole('treeitem', { name: folder }).click()
	await picker.getByRole('button', { name: `Cull ${folder}` }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	const background = (label: string) => page.locator(`button[aria-label^="${label}"] .grid-toolbar__badge`)
		.evaluate((badge) => getComputedStyle(badge).backgroundColor)

	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	await page.getByRole('button', { name: 'Reject', exact: true }).click()
	await grid.getByRole('gridcell', { name: /^IMG_0002/ }).click()
	await expect(page.getByText('1 selected')).toBeVisible()
	const primary = await page.evaluate(() => {
		const probe = document.body.appendChild(document.createElement('div'))
		probe.style.background = 'var(--color-primary-element)'
		return getComputedStyle(probe).backgroundColor
	})

	expect(await background('Select')).toBe(primary)
	expect(await background('Review rejects')).not.toBe(primary)
})
