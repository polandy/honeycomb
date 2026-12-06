// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const FLAGS = '**/apps/honeycomb/api/v1/flags'

// spec: XMP-008.22
test('says Saving … while the flag save is held and is settled once it answers', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `SaveState ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	let release = () => {}
	const held = new Promise<void>((resolve) => (release = resolve))
	await page.route(FLAGS, async (route) => {
		await held
		await route.continue()
	})
	const state = page.locator('.grid-toolbar [role="status"]')

	await page.keyboard.press('p')
	await expect(state).toContainText('Saving')
	await expect(state).not.toHaveAttribute('data-settled', 'true')

	release()
	await expect(state).toHaveAttribute('data-settled', 'true')
	await expect(state).toContainText('All saved')
})

// spec: XMP-008.22
test('says Not saved once the flag save answers with an error', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `SaveState ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	await page.route(FLAGS, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
	const state = page.locator('.grid-toolbar [role="status"]')

	await page.keyboard.press('p')

	await expect(state).toHaveAttribute('data-settled', 'true')
	await expect(state).toContainText('Not saved')
})
