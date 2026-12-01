// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, exists, JPEG, RAW, upload } from './files.ts'

const MIN_TOUCH_TARGET = 44

const VIEWPORTS = [
	{ name: 'desktop', size: { width: 1280, height: 800 } },
	{ name: 'phone', size: { width: 390, height: 844 } },
]

for (const { name, size } of VIEWPORTS) {
	// spec: MOVE-005.13, MOVE-005.14, MOVE-005.15, MOVE-005.16, MOVE-005.18
	test(`creates the target folder in the picker and moves the photo into it on a ${name}`, async ({ page }) => {
		await page.setViewportSize(size)
		await page.goto('/index.php/apps/honeycomb/')
		const id = randomUUID().slice(0, 8)
		const folder = `New in ${id}`
		const out = `New out ${id}`
		await createFolder(page, folder)
		await createFolder(page, out)
		await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
		await upload(page, `${folder}/IMG_0001.NEF`, RAW)
		await putSettings(page, { moveTemplate: '{name}.{ext}' })
		try {
			await cullFolder(page, folder)
			await page.getByRole('button', { name: 'Select', exact: true }).click()
			await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: 'IMG_0001, JPG+NEF' }).click()
			await page.getByRole('button', { name: 'Move…', exact: true }).click()
			const dialog = page.getByRole('dialog', { name: 'Move 1 photo' })
			await dialog.getByRole('button', { name: 'Browse…' }).click()
			const picker = page.getByRole('dialog', { name: 'Choose the target folder' })
			await picker.getByRole('treeitem', { name: out }).click()

			const open = picker.getByRole('button', { name: 'New folder', exact: true })
			expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
			await open.click()
			const field = picker.getByRole('textbox', { name: `New folder in ${out}` })
			expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)
			expect((await picker.getByRole('button', { name: 'Create' }).boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET)

			await field.fill('a/b')
			await expect(picker.getByRole('alert')).toContainText('This name is not allowed')
			await expect(picker.getByRole('button', { name: 'Create' })).toBeDisabled()
			await field.fill('Escape me')
			await field.press('Escape')
			await expect(field).toBeHidden()
			await expect(picker).toBeVisible()
			expect(await exists(page, `${out}/Escape me`)).toBe(false)

			await open.click()
			await picker.getByRole('textbox', { name: `New folder in ${out}` }).fill('Wedding')
			await picker.getByRole('textbox', { name: `New folder in ${out}` }).press('Enter')
			await expect(picker.getByText(/First photo lands in .*Wedding\/IMG_0001\.jpg/)).toBeVisible()
			expect(await exists(page, `${out}/Wedding`)).toBe(true)

			await picker.getByRole('treeitem', { name: out }).click()
			await open.click()
			await picker.getByRole('textbox', { name: `New folder in ${out}` }).fill('Wedding')
			await picker.getByRole('textbox', { name: `New folder in ${out}` }).press('Enter')
			await expect(picker.getByRole('alert')).toHaveText('A folder with this name already exists here.')
			await picker.getByRole('group', { name: /^New folder in/ }).getByRole('button', { name: 'Cancel' }).click()
			await picker.getByRole('treeitem', { name: 'Wedding' }).click()

			await picker.getByRole('button', { name: 'Choose' }).click()
			await dialog.getByRole('button', { name: 'Move 2 files' }).click()
			await expect(page.getByRole('status').filter({ hasText: 'Moved IMG_0001 to Wedding' })).toBeVisible()
			expect(await exists(page, `${out}/Wedding/IMG_0001.jpg`)).toBe(true)
			expect(await exists(page, `${out}/Wedding/IMG_0001.NEF`)).toBe(true)
		} finally {
			await putSettings(page, E2E_SETTINGS)
		}
	})
}
