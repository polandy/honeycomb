// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, E2E_SETTINGS, putSettings } from './cull.ts'
import { createFolder, entryCount, JPEG, upload } from './files.ts'
import { chooseTarget } from './move-steps.ts'
import { nthPostAnswer } from './run-ends.ts'

const UPLOADS_AT_ONCE = 10
// Three requests of ADR 0029: 5, 10 and 1 pictures.
const SEVERAL_REQUESTS = 16
const REQUESTS = 3
const MOVE_PATH = '/api/v1/move'

/** A folder of `count` JPEGs and an empty target, the cull open on the folder and its move dialog on Move all with the target chosen. */
async function openMoveAll(page: Page, count: number): Promise<{ dialog: Locator, folder: string, target: string }> {
	const id = randomUUID().slice(0, 8)
	const folder = `Move big ${id}`
	const target = `Move big out ${id}`
	await createFolder(page, folder)
	await createFolder(page, target)
	const names = Array.from({ length: count }, (_, index) => `IMG_${String(index + 1).padStart(4, '0')}.jpg`)
	for (let start = 0; start < count; start += UPLOADS_AT_ONCE) {
		await Promise.all(names.slice(start, start + UPLOADS_AT_ONCE).map((name) => upload(page, `${folder}/${name}`, JPEG)))
	}
	await cullFolder(page, folder)
	await page.getByRole('button', { name: 'More' }).click()
	await page.getByRole('button', { name: /^Move all…/ }).click()
	const dialog = page.getByRole('dialog', { name: `Move ${count} photos` })
	await chooseTarget(dialog, target)
	await dialog.getByRole('button', { name: 'Next: new names' }).click()
	return { dialog, folder, target }
}

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, { moveTemplate: '{name}.{ext}' })
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

// spec: MOVE-005.10
test('lists a move of 201 pictures 200 at a time, its counts covering all of them', async ({ page }) => {
	// 201 uploads outlast the default 30 s.
	test.slow()
	const { dialog } = await openMoveAll(page, 201)

	const files = dialog.locator('.new-name__old')
	await expect(files).toHaveCount(200)
	await expect(files.last()).toHaveText('IMG_0200')
	await expect(dialog.locator('.new-names__header')).toHaveText([/201 photos · 201 files$/])
	await dialog.getByRole('button', { name: 'Show 1 more' }).click()
	await expect(files).toHaveCount(201)
	await expect(files.last()).toHaveText('IMG_0201')
	await expect(dialog.getByRole('button', { name: /^Show \d+ more$/ })).toHaveCount(0)
	await dialog.getByRole('button', { name: 'Next: confirm' }).click()
	await expect(dialog.getByRole('button', { name: 'Move 201 files' })).toBeEnabled()
})

// spec: MOVE-005.11
test('brings every request of a move back by its one Undo', async ({ page }) => {
	const { dialog, folder, target } = await openMoveAll(page, SEVERAL_REQUESTS)
	const moves: string[] = []
	page.on('request', (request) => {
		if (request.method() === 'POST' && request.url().endsWith('/api/v1/move')) {
			moves.push(request.url())
		}
	})

	await dialog.getByRole('button', { name: 'Next: confirm' }).click()
	const moved = nthPostAnswer(page, MOVE_PATH, REQUESTS)
	await dialog.getByRole('button', { name: `Move ${SEVERAL_REQUESTS} files` }).click()
	await moved
	const toast = page.getByRole('status').filter({ hasText: `Moved ${SEVERAL_REQUESTS} photos to ${target}` })
	await expect(toast).toBeVisible()
	expect(moves).toHaveLength(REQUESTS)
	expect(await entryCount(page, folder)).toBe(0)

	const movedBack = nthPostAnswer(page, MOVE_PATH, REQUESTS)
	await toast.getByRole('button', { name: 'Undo' }).click()
	await movedBack
	await expect(page.getByRole('status').filter({ hasText: `Moved ${SEVERAL_REQUESTS} files back` })).toBeVisible()
	expect(moves).toHaveLength(2 * REQUESTS)
	expect(await entryCount(page, folder)).toBe(SEVERAL_REQUESTS)
	expect(await entryCount(page, target)).toBe(0)
})
