// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { cullFolder, openFolderPicker, setPickerSubfolders } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { FIREFOX } from './firefox.ts'
import { WEBKIT } from './webkit.ts'
import { zipEntries } from './zip.ts'

const SECOND = withCaptureTime(JPEG, '2026:01:02 10:00:00')
const THIRD = withCaptureTime(JPEG, '2026:01:02 11:00:00')
/** Every browser, the iPad's WebKit too, must save the download the page opens (DOWNLOAD-001.18). */
const EVERY_BROWSER = { tag: [WEBKIT, FIREFOX] }

/** Starts the selection bar's Download and returns the one saved file's name and bytes, once the page says it started. */
async function downloadSelection(page: Page, started: string): Promise<{ name: string, bytes: Buffer }> {
	const downloads: unknown[] = []
	page.on('download', (download) => void downloads.push(download))
	const saved = page.waitForEvent('download')
	await page.getByRole('button', { name: 'Download', exact: true }).click()
	const download = await saved
	await expect(page.getByRole('status').filter({ hasText: started })).toBeVisible()
	expect(downloads).toHaveLength(1)
	return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}

// spec: DOWNLOAD-001.17
// spec: DOWNLOAD-001.18
test('downloads one photo as its original bytes', EVERY_BROWSER, async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Download ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)

	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).click()
	const { name, bytes } = await downloadSelection(page, 'Downloading 1 photo ·')

	expect(name).toBe('IMG_0001.jpg')
	expect(bytes.equals(JPEG)).toBe(true)
	await expect(page).toHaveURL(/\/apps\/honeycomb\//)
	await expect(grid).toBeVisible()
})

// spec: DOWNLOAD-001.18
test('downloads three selected photos as one ZIP and keeps the page', EVERY_BROWSER, async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Download ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, SECOND)
	await upload(page, `${folder}/IMG_0003.jpg`, THIRD)

	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	for (const name of ['IMG_0001', 'IMG_0002', 'IMG_0003']) {
		await grid.getByRole('gridcell', { name }).click()
	}
	const { name, bytes } = await downloadSelection(page, 'Downloading 3 photos ·')

	expect(name).toMatch(/^honeycomb-3-photos-\d{4}-\d{2}-\d{2}\.zip$/)
	const entries = zipEntries(bytes)
	expect([...entries.keys()].sort()).toEqual(['IMG_0001.jpg', 'IMG_0002.jpg', 'IMG_0003.jpg'])
	expect(entries.get('IMG_0003.jpg')?.equals(THIRD)).toBe(true)
	await expect(page).toHaveURL(/\/apps\/honeycomb\//)
	await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
})

// spec: DOWNLOAD-001.17, DOWNLOAD-001.3
test('downloads photos from two folders as one ZIP of their originals', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Download ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await createFolder(page, `${folder}/A`)
	await createFolder(page, `${folder}/B`)
	await upload(page, `${folder}/A/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/B/IMG_0001.jpg`, SECOND)

	const picker = await openFolderPicker(page)
	await picker.getByRole('treeitem', { name: folder }).click()
	await setPickerSubfolders(picker, true)
	await picker.getByRole('button', { name: 'Cull 2 photos' }).click()
	await expect(picker).toBeHidden()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell').nth(0).click()
	await grid.getByRole('gridcell').nth(1).click()
	const { name, bytes } = await downloadSelection(page, 'Downloading 2 photos ·')

	expect(name).toMatch(/^honeycomb-2-photos-\d{4}-\d{2}-\d{2}\.zip$/)
	const entries = zipEntries(bytes)
	expect([...entries.keys()].sort()).toEqual(['IMG_0001 (2).jpg', 'IMG_0001.jpg'])
	expect([...entries.values()].map((each) => each.toString('base64')).sort()).toEqual([JPEG, SECOND].map((each) => each.toString('base64')).sort())
})
