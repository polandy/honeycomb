// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { runHashing, showGroups } from './duplicates.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'

test.use({
	storageState: { cookies: [], origins: [] },
	viewport: { width: 1194, height: 834 },
	hasTouch: true,
	colorScheme: 'dark',
})

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `openrow-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

// spec: DUPLICATES-005.9
test('keeps the thumbnail and the keeper line of an opened duplicate row visible', async ({ page }, testInfo) => {
	await createFolder(page, 'Photos/A', user.username)
	await createFolder(page, 'Photos/B', user.username)
	await upload(page, 'Photos/A/IMG_0001.jpg', JPEG, user.username)
	await upload(page, 'Photos/B/IMG_0001.jpg', JPEG, user.username)
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
	await page.getByRole('button', { name: 'Scan library' }).click()
	runHashing()
	await page.goto(PAGE)
	await showGroups(page)

	const row = page.locator('[data-duplicate-group]')
	await expect(row).toHaveCount(1)
	await row.locator('[data-duplicate-open]').tap()
	await expect(row.locator('[data-duplicate-open]')).toHaveAttribute('aria-expanded', 'true')

	const overlay = row.locator('[data-duplicate-open]')
	await expect(overlay).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
	await expect(row.locator('.duplicate-row__thumb')).toBeVisible()
	await expect(row.locator('.duplicate-row__line')).toContainText('Keeps IMG_0001.jpg')
	await page.screenshot({ path: testInfo.outputPath('duplicates-open-row.png'), animations: 'disabled' })
})
