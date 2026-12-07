// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, entryCount, JPEG, upload } from './files.ts'
import { chooseTarget, toConfirm } from './move-steps.ts'

// Three requests of ADR 0029: 5, 10 and 1 pictures.
const PICTURES = 16

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { moveTemplate: '{name}.{ext}' })
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: MOVE-003.11, MOVE-003.12
test('shows the interrupted move with its counts after a reload while its second request is held', async ({ page }) => {
	const id = randomUUID().slice(0, 8)
	const folder = `Move interrupted ${id}`
	const target = `Move interrupted out ${id}`
	await createFolder(page, folder)
	await createFolder(page, target)
	await Promise.all(Array.from({ length: PICTURES }, (_, index) => upload(page, `${folder}/IMG_${String(index + 1).padStart(2, '0')}.jpg`, JPEG)))
	await cullFolder(page, folder)
	let moves = 0
	let held = () => {}
	const second = new Promise<void>((resolve) => {
		held = resolve
	})
	await page.route('**/api/v1/move', async (route) => {
		moves++
		if (moves === 2) {
			held()
			return
		}
		await route.continue()
	})
	await page.getByRole('button', { name: 'More' }).click()
	await page.getByRole('button', { name: /^Move all…/ }).click()
	const dialog = page.getByRole('dialog', { name: `Move ${PICTURES} photos` })
	await chooseTarget(dialog, target)
	await toConfirm(dialog)

	await dialog.getByRole('button', { name: `Move ${PICTURES} files` }).click()
	await second
	page.on('dialog', (leave) => void leave.accept())
	await page.reload()

	const notice = page.locator('.move-interrupted')
	await expect(notice).toContainText(`A move was interrupted: 5 moved, 0 failed, ${PICTURES - 5} not started`)
	expect(moves).toBe(2)
	expect(await entryCount(page, target)).toBe(5)
	await notice.getByRole('button', { name: 'Show report' }).click()
	const report = page.getByRole('dialog', { name: 'Move interrupted' })
	await expect(report.locator('.trash-files__row')).toHaveCount(PICTURES - 5)
	await report.getByRole('button', { name: 'Close' }).click()
	await page.reload()
	await expect(page.locator('#content-vue[data-settled]')).toBeAttached()
	await expect(notice).toHaveCount(0)
})
