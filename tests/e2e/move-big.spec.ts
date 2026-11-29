// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, entryCount, JPEG, upload } from './files.ts'

const PICTURES = 201
const UPLOADS_AT_ONCE = 10
const names = Array.from({ length: PICTURES }, (_, index) => `IMG_${String(index + 1).padStart(4, '0')}.jpg`)

// spec: MOVE-005.10, MOVE-005.11
test('lists a big move in pages of 200 and brings every request of it back by one Undo', async ({ page }) => {
	// 201 uploads and a move of seven requests and its undo outlast the default 30 s.
	test.slow()
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const folder = `Move big ${id}`
	const target = `Move big out ${id}`
	await createFolder(page, folder)
	await createFolder(page, target)
	for (let start = 0; start < PICTURES; start += UPLOADS_AT_ONCE) {
		await Promise.all(names.slice(start, start + UPLOADS_AT_ONCE).map((name) => upload(page, `${folder}/${name}`, JPEG)))
	}

	await putSettings(page, { moveTemplate: '{name}.{ext}' })
	try {
		await cullFolder(page, folder)
		await page.getByRole('button', { name: 'More' }).click()
		await page.getByRole('button', { name: /^Move all…/ }).click()
		const dialog = page.getByRole('dialog', { name: `Move ${PICTURES} photos` })
		await dialog.getByRole('button', { name: 'Browse…' }).click()
		const browse = page.getByRole('dialog', { name: 'Choose the target folder' })
		await browse.getByRole('treeitem', { name: target }).click()
		await browse.getByRole('button', { name: 'Choose' }).click()

		const files = dialog.getByRole('list', { name: 'Files that will be moved' }).getByRole('listitem')
		await expect(files).toHaveCount(200)
		await expect(files.last()).toContainText('IMG_0200.jpg')
		await expect(dialog.locator('.delete-stats')).toContainText(`${PICTURES}photos`)
		await dialog.getByRole('button', { name: 'Show 1 more' }).click()
		await expect(files).toHaveCount(PICTURES)
		await expect(files.last()).toContainText('IMG_0201.jpg')
		await expect(dialog.getByRole('button', { name: /^Show \d+ more$/ })).toHaveCount(0)

		await dialog.getByRole('button', { name: `Move ${PICTURES} files` }).click()
		const toast = page.getByRole('status').filter({ hasText: `Moved ${PICTURES} photos to ${target}` })
		await expect(toast).toBeVisible()
		expect(await entryCount(page, folder)).toBe(0)
		await toast.getByRole('button', { name: 'Undo' }).click()
		await expect(page.getByRole('status').filter({ hasText: `Moved ${PICTURES} files back` })).toBeVisible()
		expect(await entryCount(page, folder)).toBe(PICTURES)
		expect(await entryCount(page, target)).toBe(0)
	} finally {
		await putSettings(page, E2E_SETTINGS)
	}
})
