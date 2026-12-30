// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'

/** A library root without photos of its own: a trip of two days, and a folder beside it. */
const PHOTOS: Record<string, number> = { 'Iceland/Day 1': 2, 'Iceland/Day 2': 1, Jura: 1 }
/** The library root the search runs over. */
export const ROOT = 'Library'
// The reference devices (docs/dev/plan.md Reference devices): the tree beside the grid, as a drawer, and on a phone.
export const WIDE = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'ipad-mini-landscape', width: 1133, height: 744 }]
export const TABLETS = [{ name: 'ipad-mini-portrait', width: 744, height: 1133 }, { name: 'ipad-pro-11-portrait', width: 834, height: 1210 }]
export const PHONES = [{ name: 'pixel-9-pro', width: 427, height: 952 }, { name: 'phone-390', width: 390, height: 844 }]
export const SEARCH_ENDPOINT = '/apps/honeycomb/api/v1/search'

/** A loupe title row of this width or less has *Show in folder* in More (LOUPE-001.51). */
export const NARROW_FOR_WORDS = 960

/** Gives each test a fresh user with the library of PHOTOS under ROOT, and deletes the user after. */
export function useSearchLibrary(): void {
	test.use({ storageState: { cookies: [], origins: [] } })
	withoutSampleFiles()

	let user = { username: '', password: '' }
	test.beforeEach(async ({ page }) => {
		user = { username: `search-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
		await addUser(user)
		await logIn(page, user)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
		for (const path of [ROOT, `${ROOT}/Iceland`, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
			await createFolder(page, path, user.username)
		}
		for (const [folder, photos] of Object.entries(PHOTOS)) {
			for (let photo = 1; photo <= photos; photo++) {
				await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, JPEG, user.username)
			}
		}
		await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	})

	test.afterEach(async ({ page }) => {
		await deleteUser(user.username, page)
	})
}

/** Opens *Browse* from the navigation on the first folder *Day 1*, closing the navigation where it covers the page. */
export async function openBrowse(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: 'More for Jura' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
	if ((page.viewportSize()?.width ?? 0) < 1024 && await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
	}
}

/** Presses *Show in folder*: a button of the loupe's title row, in More where the row has no room for it (LOUPE-001.51). */
export async function showInFolder(page: Page): Promise<void> {
	const row = page.getByRole('dialog', { name: 'Loupe' }).locator('header.loupe-title-row')
	if ((await row.boundingBox())!.width > NARROW_FOR_WORDS) {
		await row.getByRole('button', { name: 'Show in folder' }).click()
		return
	}
	await row.getByRole('button', { name: 'More', exact: true }).click()
	await page.getByRole('menuitem', { name: 'Show in folder' }).click()
}
