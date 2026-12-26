// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, exists, JPEG, pickLabel, RAW, upload } from './files.ts'
import { chooseTarget, toConfirm } from './move-steps.ts'
import { pressBarAction } from './selection-bar.ts'
import { WEBKIT } from './webkit.ts'

// spec: MOVE-004.1, MOVE-004.3, MOVE-004.9, MOVE-004.11
test('moves the selection to a folder chosen in the tree and brings it back by Undo', { tag: WEBKIT }, async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const folder = `Move ${id}`
	const target = `Out ${id}`
	await createFolder(page, folder)
	await createFolder(page, target)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.NEF`, RAW)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)

	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).click()
	await pressBarAction(page, 'Move…')

	const dialog = page.getByRole('dialog', { name: 'Move 1 photo' })
	await dialog.getByRole('textbox', { name: 'Job code' }).fill('Trip')
	await chooseTarget(dialog, target)
	await toConfirm(dialog)
	await expect(dialog.locator('.move-confirm__row').first()).toContainText(`/${target}`)
	await dialog.getByRole('button', { name: 'Move 2 files' }).click()

	await expect(dialog).toBeHidden()
	const toast = page.getByRole('status').filter({ hasText: `Moved IMG_0001 to ${target}` })
	await expect(toast).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	await expect(grid.getByRole('gridcell', { name: 'IMG_0002, JPG only' })).toBeVisible()

	await toast.getByRole('button', { name: 'Undo' }).click()
	await expect(page.getByRole('status').filter({ hasText: 'Moved 2 files back' })).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await expect(grid.getByRole('gridcell', { name: 'IMG_0001' })).toBeVisible()
})

// spec: MOVE-001.16, MOVE-001.17
test('moves the digiKam and darktable sidecars under the names those programs read', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const folder = `Sidecars ${id}`
	const target = `Sidecars out ${id}`
	await createFolder(page, folder)
	await createFolder(page, target)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.NEF`, RAW)
	for (const sidecar of ['IMG_0001.NEF.xmp', 'IMG_0001.xmp', 'IMG_0001_01.NEF.xmp']) {
		await upload(page, `${folder}/${sidecar}`, pickLabel(0))
	}
	await putSettings(page, { moveTemplate: 'R{number}.{ext}' })
	try {
		await cullFolder(page, folder)
		const grid = page.getByRole('grid', { name: 'Photos' })
		await page.getByRole('button', { name: 'Select', exact: true }).click()
		await grid.getByRole('gridcell', { name: 'IMG_0001' }).click()
		await pressBarAction(page, 'Move…')

		const dialog = page.getByRole('dialog', { name: 'Move 1 photo' })
		await chooseTarget(dialog, target)
		await dialog.getByRole('button', { name: 'Next: new names' }).click()
		await dialog.getByRole('button', { name: 'Files of IMG_0001' }).click()
		const moved = ['R0001.jpg', 'R0001.NEF', 'R0001.NEF.xmp', 'R0001.xmp', 'R0001_01.NEF.xmp']
		for (const name of moved) {
			await expect(dialog.getByText(`→ /${target}/${name}`, { exact: true })).toBeVisible()
		}
		await dialog.getByRole('button', { name: 'Next: confirm' }).click()
		await dialog.getByRole('button', { name: 'Move 5 files' }).click()
		await expect(page.getByRole('status').filter({ hasText: `Moved IMG_0001 to ${target}` })).toBeVisible()

		for (const name of moved) {
			expect(await exists(page, `${target}/${name}`), name).toBe(true)
		}
	} finally {
		await putSettings(page, E2E_SETTINGS)
	}
})

// spec: MOVE-004.42
test('takes along a sidecar another program wrote after the folder was opened', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const [folder, target] = [`Late ${id}`, `Late out ${id}`]
	await createFolder(page, folder)
	await createFolder(page, target)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	await grid.getByRole('gridcell', { name: 'IMG_0001' }).click()
	await pressBarAction(page, 'Move…')
	const dialog = page.getByRole('dialog', { name: 'Move 1 photo' })
	await dialog.getByRole('textbox', { name: 'Job code' }).fill('Trip')
	await chooseTarget(dialog, target)
	await toConfirm(dialog)
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, pickLabel(0))

	await dialog.getByRole('button', { name: 'Move 1 file' }).click()

	const toast = page.getByRole('status').filter({ hasText: `Moved IMG_0001 to ${target}` })
	await expect(toast).toBeVisible()
	expect(await exists(page, `${folder}/IMG_0001.jpg.xmp`)).toBe(false)
	await toast.getByRole('button', { name: 'Undo' }).click()
	await expect(page.getByRole('status').filter({ hasText: 'Moved 2 files back' })).toBeVisible()
	expect(await exists(page, `${folder}/IMG_0001.jpg.xmp`)).toBe(true)
})

// spec: MOVE-004.44
test('counts photos as moved on Retry when the server had moved them without an answer', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const [folder, target] = [`Unanswered ${id}`, `Unanswered out ${id}`]
	await createFolder(page, folder)
	await createFolder(page, target)
	for (let photo = 1; photo <= 6; photo++) {
		await upload(page, `${folder}/IMG_000${photo}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(6)
	await page.keyboard.press('Control+a')
	await pressBarAction(page, 'Move…')
	const dialog = page.getByRole('dialog', { name: 'Move 6 photos' })
	await dialog.getByRole('textbox', { name: 'Job code' }).fill('Trip')
	await chooseTarget(dialog, target)
	await toConfirm(dialog)
	let requests = 0
	await page.route('**/apps/honeycomb/api/v1/move', async (route) => {
		requests++
		if (requests !== 2) {
			return route.continue()
		}
		await route.fetch()
		return route.abort('connectionreset')
	})

	await dialog.getByRole('button', { name: 'Move 6 files' }).click()
	const report = page.getByRole('dialog').filter({ hasText: 'The failed files stay' })
	await expect(report).toContainText('IMG_0006.jpg')
	expect(await exists(page, `${folder}/IMG_0006.jpg`)).toBe(false)
	await report.getByRole('button', { name: 'Retry' }).click()

	await expect(page.getByRole('status').filter({ hasText: `Moved 6 photos to ${target}` })).toBeVisible()
	await expect(grid.getByRole('gridcell')).toHaveCount(0)
	expect(requests).toBe(3)
})
