// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { cullFolder, openFolderPicker, setPickerSubfolders } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { zipEntries } from './zip.ts'

const SECOND = withCaptureTime(JPEG, '2026:01:02 10:00:00')

/** Starts the selection bar's Download and returns the saved file's name and bytes. */
async function downloadSelection(page: Page): Promise<{ name: string, bytes: Buffer }> {
	await page.getByRole('button', { name: 'Download', exact: true }).click()
	const saved = page.waitForEvent('download')
	await page.getByRole('menuitem', { name: 'Download', exact: true }).click()
	const download = await saved
	return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}

// spec: DOWNLOAD-001.17
test('downloads one photo as its original bytes', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Download ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)

	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).click()
	const { name, bytes } = await downloadSelection(page)

	expect(name).toBe('IMG_0001.jpg')
	expect(bytes.equals(JPEG)).toBe(true)
	await expect(page.getByRole('status').filter({ hasText: 'Downloading 1 photo ·' })).toBeVisible()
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
	const { name, bytes } = await downloadSelection(page)

	expect(name).toMatch(/^honeycomb-2-photos-\d{4}-\d{2}-\d{2}\.zip$/)
	const entries = zipEntries(bytes)
	expect([...entries.keys()].sort()).toEqual(['IMG_0001 (2).jpg', 'IMG_0001.jpg'])
	expect([...entries.values()].map((each) => each.toString('base64')).sort()).toEqual([JPEG, SECOND].map((each) => each.toString('base64')).sort())
})
