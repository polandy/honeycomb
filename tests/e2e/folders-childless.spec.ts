// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const ROOT = 'Flat'
const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]

test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `childless-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, ROOT, user.username)
	await upload(page, `${ROOT}/IMG_0001.jpg`, JPEG, user.username)
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

// spec: FOLDERS-009.33
test('lists a single root without subfolders as the folder All counts', async ({ page }, testInfo) => {
	for (const viewport of VIEWPORTS) {
		await page.setViewportSize(viewport)
		await page.goto('/index.php/apps/honeycomb/')
		const list = page.locator('.folders-screen')

		await expect(list.getByRole('group', { name: 'Filter' }).getByRole('button', { name: /^All/ })).toHaveText(/^All\s*1$/)
		await expect(list.getByRole('article')).toHaveCount(1)
		await expect(list.getByRole('article', { name: `Photos directly in ${ROOT}` })).toContainText('1 photo')
		await expect(list.getByText('No folders here.')).toHaveCount(0)

		expect(await list.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
		expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
		const outside = await list.locator('*:visible').evaluateAll((all) => all.filter((each) => {
			const box = each.getBoundingClientRect()
			return box.width > 1 && (box.left < -0.5 || box.right > window.innerWidth + 0.5)
		}).map((each) => each.className))
		expect(outside).toEqual([])
		await page.screenshot({ path: testInfo.outputPath(`folders-childless-${viewport.width}.png`) })
	}
})
