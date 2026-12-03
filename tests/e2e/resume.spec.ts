// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

// spec: DECISIONS-002.7
test('saves where the loupe stands and offers to continue there after a fresh start', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Resume ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const fileIds: number[] = []
	for (const name of ['IMG_0001', 'IMG_0002', 'IMG_0003']) {
		fileIds.push(await upload(page, `${folder}/${name}.jpg`, JPEG))
	}

	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/positions') && response.request().method() === 'PUT' && response.request().postDataJSON().fileId === fileIds[1] && response.ok())
	await page.keyboard.press('ArrowRight')
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await saved

	await cullFolder(page, folder)
	await expect(page.getByRole('status').filter({ hasText: 'Continue where you left off' })).toHaveCount(0)
	const offer = page.getByRole('button', { name: 'Continue where you left off' })
	await expect(offer).toBeVisible()
	await offer.click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await expect(loupe.getByText('2 of 3')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await expect(offer).toHaveCount(0)
})

// spec: DECISIONS-002.17
test('a browser reload lands on the same picture of the same folder', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Reload ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of ['IMG_0001', 'IMG_0002', 'IMG_0003']) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}

	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await page.keyboard.press('ArrowRight')
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()

	await page.reload()

	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await expect(loupe.getByText('2 of 3')).toBeVisible()
})
