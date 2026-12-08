// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const FLAGS = '**/apps/honeycomb/api/v1/flags'

// spec: XMP-008.19
test('asks before closing while a decision is unsaved, and closes without asking once it is saved', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Leave ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	let release = () => {}
	const held = new Promise<void>((resolve) => (release = resolve))
	await page.route(FLAGS, async (route) => {
		await held
		await route.continue()
	})
	const dialogs: string[] = []
	page.on('dialog', (dialog) => {
		dialogs.push(dialog.type())
		void dialog.dismiss()
	})

	await page.keyboard.press('p')
	await expect(page.locator('#content-vue[data-writes-pending]')).toBeAttached()
	const asked = page.waitForEvent('dialog')
	await page.close({ runBeforeUnload: true })
	await asked
	expect(dialogs).toEqual(['beforeunload'])

	release()
	await expect(page.locator('#content-vue[data-settled]:not([data-writes-pending])')).toBeAttached()
	const closed = page.waitForEvent('close')
	await page.close({ runBeforeUnload: true })
	await closed
	expect(dialogs).toEqual(['beforeunload'])
})

// spec: XMP-008.23
test('asks before the Library link leaves a cull with a pending save, Cancel stays, and leaves without asking once saved', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Leave ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, folder)
	let release = () => {}
	const held = new Promise<void>((resolve) => (release = resolve))
	await page.route(FLAGS, async (route) => {
		await held
		await route.continue()
	})
	const openLibrary = async () => {
		const toggle = page.locator('.app-navigation-toggle')
		if (await toggle.getAttribute('aria-expanded') !== 'true') {
			await toggle.click()
		}
		await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folders', exact: true }).click()
	}
	const dialog = page.getByRole('dialog', { name: 'Leave with unsaved decisions?' })

	await page.keyboard.press('p')
	await expect(page.locator('#content-vue[data-writes-pending]')).toBeAttached()
	await openLibrary()
	await expect(dialog).toBeVisible()
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	await expect(dialog).toBeHidden()
	expect(page.url()).toContain('#/browse/')

	release()
	await expect(page.locator('#content-vue[data-settled]:not([data-writes-pending])')).toBeAttached()
	await openLibrary()
	await expect(dialog).toBeHidden()
	expect(page.url()).not.toContain('#/browse/')
})
