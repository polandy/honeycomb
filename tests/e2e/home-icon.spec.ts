// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

// spec: FOLDERS-007.15
test('opens the folders home, not the folder picker, from the house icon of a cull', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Home icon ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(1)

	await page.locator('.grid-toolbar').getByRole('button', { name: 'Home', exact: true }).click()

	await expect(page.locator('.folders-home')).toBeVisible()
	await expect(page.getByRole('gridcell')).toHaveCount(0)
	await expect(page.getByRole('dialog', { name: 'Choose folders' })).toBeHidden()
})
