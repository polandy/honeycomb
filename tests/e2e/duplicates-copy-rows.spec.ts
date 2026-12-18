// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { runHashing, showGroups } from './duplicates.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'
const VIEWPORTS = [
	{ name: 'phone', width: 390, height: 844 },
	{ name: 'tablet', width: 820, height: 1180 },
	{ name: 'desktop', width: 1440, height: 900 },
]
const LONG = 'a-very-long-folder-name-'.repeat(4)

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `copyrows-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

for (const viewport of VIEWPORTS) {
	// spec: DUPLICATES-005.8
	test(`stacks four copies with long paths without sideways scroll on a ${viewport.name}`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width: viewport.width, height: viewport.height })
		for (const letter of ['A', 'B', 'C', 'D']) {
			await createFolder(page, `Photos/${LONG}${letter}`, user.username)
			await upload(page, `Photos/${LONG}${letter}/IMG_0001.jpg`, JPEG, user.username)
		}
		await putSettings(page, { libraryRoots: ['/Photos'] })
		await page.goto(PAGE)
		await page.getByRole('button', { name: 'Scan library' }).click()
		runHashing()
		await page.goto(PAGE)
		await showGroups(page)
		await page.locator('[data-duplicate-open]').first().click()

		const rows = page.locator('[data-duplicate-copy]')
		await expect(rows).toHaveCount(4)
		await expect(page.getByRole('article', { name: /^Copy 1 of 4: .*IMG_0001\.jpg, (Keep|Remove)$/ })).toBeVisible()
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
		await page.screenshot({ path: testInfo.outputPath(`duplicates-copy-rows-${viewport.name}.png`), animations: 'disabled' })
	})
}
