// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'
import { switchView } from './view-switch.ts'

const FOLDER = 'Alps'
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1280, height: 800 } },
	phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `series-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, FOLDER, user.username)
	for (const [name, seconds] of [['IMG_0001.jpg', '00'], ['IMG_0002.jpg', '01']] as const) {
		await upload(page, `${FOLDER}/${name}`, withCaptureTime(JPEG, `2026:08:14 10:00:${seconds}`), user.username)
	}
	await putSettings(page, { libraryRoots: [`/${FOLDER}`] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Opens the folder in the Cull view and its loupe on the one photo. */
async function openCullLoupe(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(2)
	await switchView(page, 'Cull')
	await grid.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
	return loupe
}

/** The elements of the loupe painted over the card, probed every few pixels across it. */
function paintedOver(card: Locator): Promise<string[]> {
	return card.evaluate((element) => {
		const { left, top, right, bottom } = element.getBoundingClientRect()
		const found = new Set<string>()
		// Inside the rounded corners.
		for (let x = left + 12; x < right - 12; x += 8) {
			for (let y = top + 12; y < bottom - 12; y += 8) {
				const hit = document.elementFromPoint(x, y)
				if (hit !== null && !element.contains(hit)) {
					found.add(hit.getAttribute('class') ?? hit.tagName)
				}
			}
		}
		return [...found]
	})
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-003.33
		test('says it is checking series, uncut, while the stored series are still read', async ({ page }) => {
			// Never answered: the status stays unread.
			await page.route('**/apps/honeycomb/api/v1/series/lookup', () => undefined)
			const loupe = await openCullLoupe(page)
			await page.keyboard.press('ArrowRight')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const line = loupe.locator('.loupe-end-card .end-card-summary__point')
			await expect(line).toContainText('checking series…')
			expect(await line.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
		})

		// spec: BROWSE-003.33
		test('warns of the series not done on the end card and opens the first', async ({ page }, testInfo) => {
			const loupe = await openCullLoupe(page)
			await page.keyboard.press('ArrowRight')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			const line = card.locator('.end-card-summary__point')
			await expect(line).toHaveText('1 series not done')
			expect(await paintedOver(card)).toEqual([])
			const primary = card.locator('.end-card-actions__primary')
			const before = await primary.boundingBox()
			if (name === 'phone') {
				await expectTouchTargets(card, 'end card with a series warning on a phone')
			}
			await page.screenshot({ path: testInfo.outputPath(`end-card-series-${name}.png`), animations: 'disabled' })

			await card.getByRole('tab', { name: 'Details' }).click()
			await expect(card.locator('.end-card-summary__details')).toContainText('1 · 0 done')
			expect(await primary.boundingBox()).toEqual(before)
			await card.getByRole('tab', { name: 'Summary' }).click()
			await card.getByRole('button', { name: 'Open the first' }).click()

			await expect(page.getByRole('dialog', { name: /^Series of 2/ })).toBeVisible()
		})
	})
}
