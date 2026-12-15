// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, flagsOf, JPEG, upload } from './files.ts'

// spec: XMP-008.20, XMP-008.21
test('keeps a decision pressed right before the page is left, and writes its sidecar on the next visit', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Leave flush ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()

	await page.keyboard.press('x')
	await page.goto('about:blank')

	await page.goto('/index.php/apps/honeycomb/')
	await expect.poll(() => flagsOf(page, folder)).toEqual({ IMG_0001: 'rejected' })
	await cullFolder(page, folder)
	await expect.poll(async () => (await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${folder}/IMG_0001.jpg.xmp`, { headers: await apiHeaders(page) })).status()).toBe(200)
})
