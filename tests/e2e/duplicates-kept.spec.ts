// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { scanAndHash, showGroups } from './duplicates.ts'
import { createFolder, exists, JPEG, upload } from './files.ts'
import { addUser, containerShell, deleteUser, logIn, occ, requestsAnswered, withoutSampleFiles } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'
const READ_ONLY = 'Photos/Family'
const VIEWPORTS = [
	{ name: 'phone', width: 390, height: 844 },
	{ name: 'tablet', width: 744, height: 1133 },
	{ name: 'desktop', width: 1280, height: 800 },
]

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }

/** Sets the rights of the folder on the server's disk and lets Nextcloud read them. */
async function setFolderRights(rights: 'a-w' | 'u+w'): Promise<void> {
	containerShell(`chmod ${rights} '/var/www/html/data/${user.username}/files/${READ_ONLY}'`)
	await occ(['files:scan', '--path', `/${user.username}/files/Photos`])
}

const fitsTheWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test.beforeEach(async ({ page }) => {
	user = { username: `kept-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	await addUser(user)
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async ({ page }) => {
	// The rescan is an occ run, and the page is still live.
	await requestsAnswered(page)
	await setFolderRights('u+w')
	await deleteUser(user.username, page)
})

// spec: DUPLICATES-006.27
test('says why a copy in a read-only folder stays and moves only the other one in a batch', async ({ page }, testInfo) => {
	for (const folder of ['Photos', 'Photos/Backup', READ_ONLY]) {
		await createFolder(page, folder, user.username)
	}
	await upload(page, 'Photos/IMG_0001.jpg', JPEG, user.username)
	await upload(page, 'Photos/Backup/IMG_0001.jpg', JPEG, user.username)
	await upload(page, `${READ_ONLY}/IMG_0001.jpg`, JPEG, user.username)
	await setFolderRights('a-w')
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
	await scanAndHash(page, 'Scan library')
	await page.goto(PAGE)
	await showGroups(page)
	await page.locator('[data-duplicate-open]').click()

	const stays = page.getByRole('article', { name: /Photos\/Family\/IMG_0001\.jpg, Kept: you may not delete it$/ })
	for (const viewport of VIEWPORTS) {
		await page.setViewportSize({ width: viewport.width, height: viewport.height })
		await stays.scrollIntoViewIfNeeded()
		await expect(stays.getByText('Kept: you may not delete it')).toBeVisible()
		expect(await fitsTheWidth(page)).toBe(true)
		await page.screenshot({ path: testInfo.outputPath(`duplicates-kept-${viewport.name}.png`), animations: 'disabled' })
	}
	await expect(page.locator('[data-duplicate-remove]')).toHaveText('Move 1 copy to trash…')

	await page.goto(PAGE)
	await showGroups(page)
	await page.getByRole('checkbox', { name: 'Select all suggested' }).check()
	await page.getByRole('button', { name: 'Review and move to trash…' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 1 copy to trash' }).click()

	await expect(page.locator('[data-cleanup-report]')).toContainText('Cleaned 1 group, 1 copy')
	expect(await exists(page, 'Photos/Backup/IMG_0001.jpg', user.username)).toBe(false)
	expect(await exists(page, 'Photos/IMG_0001.jpg', user.username)).toBe(true)
	expect(await exists(page, `${READ_ONLY}/IMG_0001.jpg`, user.username)).toBe(true)

	await showGroups(page)
	const tick = page.locator('[data-duplicate-select]')
	await expect(tick).toHaveAttribute('data-tip-reason', 'No copy is marked Remove')
	await expect(page.locator('[data-duplicate-group]')).not.toContainText('saves')
})
