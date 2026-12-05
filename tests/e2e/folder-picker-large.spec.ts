// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { openFolderPicker } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const PHONE = { width: 393, height: 700 }
const LARGE_LISTING = 30_000

test.use({ viewport: PHONE, hasTouch: true })

// spec: LISTING-003.25
test('counts tens of thousands of photos on a phone with the status line and the button in view', async ({ page }) => {
	const root = `Large ${randomUUID().slice(0, 8)}`
	await page.goto('/index.php/apps/honeycomb/')
	await createFolder(page, root)
	await upload(page, `${root}/IMG_0001.jpg`, JPEG)
	await page.reload()
	// The real listing of the one photo, padded with synthetic pictures up to a library's size.
	await page.route('**/apps/honeycomb/api/v1/entries**', async (route) => {
		const body = await (await route.fetch()).json() as { entries: { fileId: number, path: string }[] }
		const [first] = body.entries
		const padding = Array.from({ length: LARGE_LISTING }, (_, index) => ({ ...first!, fileId: 9_000_000 + index, path: `/${root}/Year ${index % 20}/IMG_${index}.jpg` }))
		await route.fulfill({ json: { ...body, entries: [...body.entries, ...padding] } })
	})

	const picker = await openFolderPicker(page)
	await picker.getByRole('treeitem').filter({ has: page.locator('.folder-tree__name').getByText(root, { exact: true }) }).click()

	const confirm = picker.getByRole('button', { name: /^Cull / })
	await expect(confirm).toBeEnabled()
	await expect(picker.getByText(/^30,001 photos in \d+ folders?$/)).toBeInViewport()
	await expect(confirm).toBeInViewport()
	await confirm.click()
	await expect(page.getByRole('grid', { name: 'Photos' })).toBeVisible()
})
