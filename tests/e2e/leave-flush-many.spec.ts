// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, flagsOf, JPEG, upload } from './files.ts'

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }
const SAVING = '#content-vue[data-writes-pending]'
const DECIDED = { IMG_0001: 'picked', IMG_0002: 'rejected' }

/** The stored flags of the two decided photos; the third has a row or none depending on the leave. */
async function decidedFlags(page: Page, folder: string) {
	const { IMG_0001, IMG_0002 } = await flagsOf(page, folder)
	return { IMG_0001, IMG_0002 }
}

/** Opens a cull of three photos in the grid, with the first one focused; the third stays undecided, so no *Cull finished* covers the page. */
async function gridOfThree(page: Page): Promise<string> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Leave flush many ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of ['IMG_0001', 'IMG_0002', 'IMG_0003']) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	const first = page.getByRole('gridcell', { name: /IMG_0001/ })
	await first.focus()
	await expect(first).toBeFocused()
	return folder
}

/** Rejects and picks the focused photo and rejects the next one, in quick succession. */
async function threeQuickDecisions(page: Page): Promise<void> {
	await page.keyboard.press('x')
	await page.keyboard.press('p')
	await page.keyboard.press('ArrowRight')
	await page.keyboard.press('x')
}

/** Leaves the page, reopens the app and finds each photo stored with its last decision. */
async function leaveAndFindStored(page: Page, folder: string): Promise<void> {
	await page.goto('about:blank')
	await page.goto('/index.php/apps/honeycomb/')
	await expect.poll(() => decidedFlags(page, folder)).toEqual(DECIDED)
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
	test.describe(name, () => {
		test.use({ viewport })

		// spec: XMP-008.20, XMP-008.27, DECISIONS-001.51
		test('keeps all three quick decisions on two photos when the page is left while the first still saves, also when that save lands last', async ({ page }) => {
			const folder = await gridOfThree(page)
			// The first save never answers, so the two after it wait behind it until the page hides.
			let held = false
			await page.route('**/api/v1/flags', async (route) => {
				if (!held && route.request().method() === 'PUT') {
					held = true
					return
				}
				await route.fallback()
			})
			const firstSave = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/v1/flags'))
			await threeQuickDecisions(page)
			await expect(page.locator(SAVING)).toBeAttached()
			const late = (await firstSave).postDataJSON() as unknown
			await leaveAndFindStored(page, folder)

			// The held save reaches the server after the flush, as a slow request does.
			const landed = await page.request.put('/index.php/apps/honeycomb/api/v1/flags', { data: late, headers: await apiHeaders(page) })
			expect(landed.status(), await landed.text()).toBe(200)
			expect(await decidedFlags(page, folder)).toEqual(DECIDED)
		})

		// spec: XMP-008.27
		test('keeps all three quick decisions in the grid when the page is left at once, with no request routed', async ({ page }) => {
			const folder = await gridOfThree(page)
			await threeQuickDecisions(page)
			await expect(page.locator(SAVING)).toBeAttached()
			await leaveAndFindStored(page, folder)
		})

		// spec: XMP-008.27
		test('keeps all three quick decisions in the grid when the cull is left for the folders inside the app', async ({ page }) => {
			const folder = await gridOfThree(page)
			// The first save waits until Leave is pressed, so the dialog always asks; this path sends no keepalive.
			let release = () => {}
			const held = new Promise<void>((resolve) => (release = resolve))
			await page.route('**/api/v1/flags', async (route) => {
				await held
				await route.fallback()
			})
			await threeQuickDecisions(page)
			await expect(page.locator(SAVING)).toBeAttached()
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await toggle.click()
			}
			await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folders', exact: true }).click()
			const dialog = page.getByRole('dialog', { name: 'Leave with unsaved decisions?' })
			await dialog.getByRole('button', { name: 'Leave' }).click()
			release()
			await expect(page.locator('#content-vue[data-settled]:not([data-writes-pending])')).toBeAttached()
			expect(page.url()).not.toContain('#cull=')

			await page.reload()
			expect(await decidedFlags(page, folder)).toEqual(DECIDED)
		})
	})
}
