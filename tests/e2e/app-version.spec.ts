// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { focusTaken } from './cull.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'iPad', width: 1194, height: 834 },
	{ name: 'phone', width: 390, height: 844 },
]
/** A day outside December and January, so the navigation shows no year-review hint on any date. */
const NO_YEAR_REVIEW = new Date(2026, 5, 15, 12)
const INSTALLED = /<version>([^<]+)<\/version>/.exec(readFileSync(new URL('../../appinfo/info.xml', import.meta.url), 'utf8'))![1]!

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `ver-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.clock.setFixedTime(NO_YEAR_REVIEW)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

for (const viewport of VIEWPORTS) {
	for (const scheme of SCHEMES) {
		// spec: APP-001.41, SETTINGS-001.43, LISTING-003.32
		test(`the footer shows the installed version and opens Settings at About, ${viewport.name}, ${scheme}`, async ({ page }) => {
			await page.setViewportSize(viewport)
			await page.emulateMedia({ colorScheme: scheme })
			await page.goto('/index.php/apps/honeycomb/')
			const toggle = page.locator('.app-navigation-toggle')
			if ((await toggle.getAttribute('aria-expanded')) === 'false') {
				await toggle.click()
			}

			const line = page.getByRole('button', { name: `About honeycomb ${INSTALLED}` })
			await expect(line).toHaveText(`honeycomb ${INSTALLED}`)
			const clickable = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--default-clickable-area')))
			expect((await line.boundingBox())!.height).toBeGreaterThanOrEqual(clickable)
			await expectAccessible(page, `navigation footer, ${viewport.name}, ${scheme}`)

			await line.click()
			const dialog = page.getByRole('dialog', { name: 'Settings' })
			await focusTaken(dialog)
			await expect(dialog.getByRole('heading', { name: 'About' })).toBeInViewport()
			// The What's new section repeats the version in a button, so only the paragraph names the version line.
			await expect(dialog.getByRole('paragraph').filter({ hasText: new RegExp(`^\\s*${INSTALLED.replaceAll('.', '\\.')}\\s*$`) })).toBeVisible()
			await expect(dialog.getByRole('link', { name: 'Every change on GitHub' })).toBeVisible()
			await expectAccessible(page, `About, ${viewport.name}, ${scheme}`)
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
		})
	}
}
