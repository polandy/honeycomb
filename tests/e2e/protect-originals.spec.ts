// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { apiHeaders, createFolder, etagOf, exists, JPEG, upload } from './files.ts'
import { occ, requestsAnswered } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'

test.beforeEach(async () => {
	await occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
})

test.afterEach(async ({ page }) => {
	await requestsAnswered(page)
	await occ(['config:app:delete', 'honeycomb', 'protect_originals'])
})

// spec: DELETE-001.23
test('protected originals refuse a trash for good and keep the photo', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Protected ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const path = `${folder}/IMG_0001.jpg`
	const fileId = await upload(page, path, JPEG)
	const etag = await etagOf(page, path)

	const response = await page.request.post(`${API}/trash`, { data: { pictures: [[{ fileId, etag, permanent: true }]] }, headers: await apiHeaders(page) })

	expect(response.status()).toBe(403)
	expect(await response.json()).toEqual({ error: 'protected' })
	expect(await exists(page, path)).toBe(true)
	expect(await etagOf(page, path)).toBe(etag)
})

// spec: DELETE-002.37, MOVE-004.31, DELETE-003.15
test('protected originals show no delete, Remove RAWs or move control, and say so in the settings', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Protected UI ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const rejected = await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	const flagged = await page.request.put(`${API}/flags`, { data: { flags: [{ fileId: rejected, flag: 'rejected', keepRaw: false }] }, headers: await apiHeaders(page) })
	expect(flagged.status(), await flagged.text()).toBe(200)

	await cullFolder(page, folder)
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
	await page.getByRole('button', { name: 'More' }).click()
	const menu = page.locator('.grid-more-menu')
	await expect(menu.getByRole('button', { name: 'Settings' })).toBeVisible()
	for (const name of [/Review rejects/, /Remove RAWs/, /Move picks|Move filtered/, /Move all/]) {
		await expect(page.getByRole('button', { name })).toHaveCount(0)
	}
	await page.keyboard.press('Escape')
	await page.keyboard.press('Delete')
	await page.keyboard.press('m')
	await expect(page.getByRole('dialog')).toHaveCount(0)

	await page.getByRole('button', { name: 'More' }).click()
	await menu.getByRole('button', { name: 'Settings' }).click()
	const settings = page.getByRole('dialog', { name: 'Settings' })
	await expect(settings.getByText('Deleting and moving is turned off by the administrator.')).toBeVisible()
})
