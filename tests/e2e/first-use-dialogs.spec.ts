// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, dismissXmpSetup, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'

// spec: XMP-003.54
test('the digiKam setup note opens only after the cull guide is closed', async ({ page }) => {
	try {
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
		const unseen = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { data: { viewState: { xmp_setup_seen: false } }, headers: await apiHeaders(page) })
		expect(unseen.status(), await unseen.text()).toBe(200)
		const folder = `First use ${randomUUID().slice(0, 8)}`
		await createFolder(page, folder)
		await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
		await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
		await cullFolder(page, folder)
		await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()

		const loupe = page.getByRole('dialog', { name: 'Loupe' })
		const guide = loupe.getByRole('dialog', { name: 'How to cull' })
		const note = loupe.getByRole('dialog', { name: 'digiKam needs two settings' })
		await expect(guide).toBeVisible()
		await loupe.getByRole('button', { name: 'Pick', exact: true }).evaluate((button) => (button as HTMLElement).click())
		await expect(guide).toBeVisible()
		await expect(note).toBeHidden()

		await guide.getByRole('button', { name: 'Got it' }).click()
		await expect(guide).toBeHidden()
		await expect(note).toBeVisible()
	} finally {
		await dismissXmpSetup(page)
	}
})
