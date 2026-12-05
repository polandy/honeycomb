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
