// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, folderIdOf, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'

const ROOT = '/Library'
/** A folder name of 120 characters, which must not scroll the menu sideways. */
const LONG = `Trip ${'x'.repeat(115)}`
const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900, touch: false },
	{ name: 'iPad landscape', width: 1194, height: 834, touch: true },
	{ name: 'phone', width: 390, height: 844, touch: true },
]
/** The menu's entries and its separator, in their order. */
const MENU = ['Cull with subfolders', 'Mark done', 'Browse', 'Open in Files', 'Move folder…', 'Check as selection folder…', '—', 'Delete folder…']

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

/** A fresh user with `Library/Alps`, `Library/Beach/Auswahl` and the folder of the long name, each with one photo. */
async function setUp(page: Page): Promise<void> {
	drainRequests = trackRequests(page)
	user = { username: `folder-delete-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const folder of ['Library', 'Library/Alps', 'Library/Beach', 'Library/Beach/Auswahl', `Library/${LONG}`]) {
		await createFolder(page, folder, user.username)
	}
	for (const folder of ['Alps', 'Beach/Auswahl', LONG]) {
		await upload(page, `Library/${folder}/IMG_0001.jpg`, JPEG, user.username)
	}
}

test.afterEach(async () => {
	await drainRequests()
	occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	occ(['user:delete', user.username])
})

/** Opens the flat list of every folder of the library root. */
async function openList(page: Page) {
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.goto('/index.php/apps/honeycomb/')
	const list = page.locator('.folders-screen')
	await list.getByRole('group', { name: 'Filter' }).getByRole('button', { name: /^Suggested/ }).click()
	await expect(list.getByRole('article', { name: 'Alps' })).toBeVisible()
	return list
}

/** Opens the ⋯ menu of the folder `name`. */
async function openMenu(page: Page, name: string) {
	const list = await openList(page)
	await list.getByRole('button', { name: `More for ${name}` }).click()
	const menu = page.getByRole('dialog', { name })
	await expect(menu.getByRole('button', { name: 'Delete folder…' })).toBeVisible()
	// The selection-folders entry holds a placeholder until its candidates are read.
	await expect(menu.locator('.folder-menu-item--pending')).toHaveCount(0)
	return { list, menu }
}

for (const viewport of VIEWPORTS) {
	for (const scheme of SCHEMES) {
		test.describe(`on ${viewport.name} in the ${scheme} theme`, () => {
			test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.touch, colorScheme: scheme })

			// spec: FOLDERS-007.12, DELETE-007.1
			test('groups the menu, red Delete folder… last, 44 px touch targets, no sideways scroll', async ({ page }, testInfo) => {
				await setUp(page)
				const { menu } = await openMenu(page, LONG)

				const order = await menu.locator('.folder-menu').locator('button, a, [role="separator"]').evaluateAll((all) => all.map((each) => (each.getAttribute('role') === 'separator' ? '—' : each.querySelector('.button-vue__text')?.textContent?.trim() ?? '')))
				expect(order).toEqual(MENU)
				await expect(menu.locator('.folder-menu').getByRole('group')).toHaveText([/^Cull/, /^Look/, /^Organise/])
				const colour = (label: string) => menu.getByRole('button', { name: label }).evaluate((button) => getComputedStyle(button.querySelector('.button-vue__text')!).color)
				expect(await colour('Delete folder…')).not.toBe(await colour('Browse'))
				const sideways = await menu.locator('.modal-container').evaluate((element) => element.scrollWidth - element.clientWidth)
				expect(sideways).toBeLessThanOrEqual(0)
				expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
				await expectAccessible(page, `folder menu, ${viewport.name}, ${scheme}`)
				if (viewport.touch) {
					await expectTouchTargets(menu, `folder menu, ${viewport.name}`)
				}
				await menu.screenshot({ path: testInfo.outputPath(`folder-menu-${viewport.width}-${scheme}.png`) })
			})
		})
	}
}

// spec: DELETE-007.2, DELETE-007.4, DELETE-007.5
test('moves the folder to trash after the confirm, and Restore brings it back', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await setUp(page)
	const { list, menu } = await openMenu(page, 'Alps')

	await menu.getByRole('button', { name: 'Delete folder…' }).click()
	const confirm = page.getByRole('dialog', { name: 'Move Alps to trash?' })
	await expect(confirm.getByText('1 photo ·')).toBeVisible()
	await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
	await expectAccessible(page, 'delete folder confirm')
	await confirm.screenshot({ path: testInfo.outputPath('folder-delete-confirm.png') })
	await confirm.getByRole('button', { name: 'Move folder and 1 photo to trash' }).click()

	const toast = page.getByRole('status').filter({ hasText: 'Moved Alps to trash' })
	await expect(toast).toBeVisible()
	await expect(toast.getByRole('button', { name: 'Open trash bin' })).toBeVisible()
	await expect(list.getByRole('article', { name: 'Alps' })).toHaveCount(0)
	expect(await exists(page, 'Library/Alps', user.username)).toBe(false)
	await toast.screenshot({ path: testInfo.outputPath('folder-delete-toast.png') })

	await toast.getByRole('button', { name: 'Restore' }).click()
	await expect(page.getByRole('status').filter({ hasText: 'Restored Alps' })).toBeVisible()
	await expect(list.getByRole('article', { name: 'Alps' })).toBeVisible()
	expect(await exists(page, 'Library/Alps/IMG_0001.jpg', user.username)).toBe(true)
})

// spec: DELETE-007.6
test('a denied delete leaves the folder where it is and says why', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await setUp(page)
	await page.route('**/api/v1/folders/*/trash', (route) => route.fulfill({ status: 403, json: { error: 'notPermitted' } }))
	const { list, menu } = await openMenu(page, 'Alps')

	await menu.getByRole('button', { name: 'Delete folder…' }).click()
	await page.getByRole('dialog', { name: 'Move Alps to trash?' }).getByRole('button', { name: 'Move folder and 1 photo to trash' }).click()

	await expect(page.getByRole('alert').filter({ hasText: 'You may not delete Alps' })).toBeVisible()
	await expect(list.getByRole('article', { name: 'Alps' })).toBeVisible()
	expect(await exists(page, 'Library/Alps/IMG_0001.jpg', user.username)).toBe(true)
})

// spec: DELETE-007.1, DELETE-007.6
test('protected originals hide the entry, and a forced request answers 403 protected', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await setUp(page)
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	const list = await openList(page)

	await list.getByRole('button', { name: 'More for Alps' }).click()
	const menu = page.getByRole('dialog', { name: 'Alps' })
	await expect(menu.getByRole('button', { name: 'Browse' })).toBeVisible()
	await expect(menu.getByRole('button', { name: 'Delete folder…' })).toHaveCount(0)

	const id = await folderIdOf(page, 'Library/Alps', user.username)
	const forced = await page.request.post(`/index.php/apps/honeycomb/api/v1/folders/${id}/trash`, { headers: await apiHeaders(page) })
	expect(forced.status()).toBe(403)
	expect(await forced.json()).toEqual({ error: 'protected' })
	expect(await exists(page, 'Library/Alps/IMG_0001.jpg', user.username)).toBe(true)
})

// spec: DELETE-007.7
test('a partial delete lists the files that stayed', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await setUp(page)
	await page.route('**/api/v1/folders/*/trash', (route) => route.fulfill({ status: 207, json: { result: 'partial', stayed: ['/Library/Alps/IMG_0001.jpg'] } }))
	const { menu } = await openMenu(page, 'Alps')

	await menu.getByRole('button', { name: 'Delete folder…' }).click()
	await page.getByRole('dialog', { name: 'Move Alps to trash?' }).getByRole('button', { name: 'Move folder and 1 photo to trash' }).click()
	const toast = page.getByRole('alert').filter({ hasText: 'Moved part of Alps to trash; 1 file stayed' })
	await toast.getByRole('button', { name: 'Details' }).click()

	await expect(page.getByRole('dialog').getByText('/Library/Alps/IMG_0001.jpg')).toBeVisible()
})

// spec: SELFOLDERS-001.13
test('Check as selection folder… opens the page with only that folder ticked', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await setUp(page)
	const { menu } = await openMenu(page, 'Alps')

	await menu.getByRole('button', { name: 'Check as selection folder…' }).click()

	await page.locator('.selection-folders-page[data-settled]').waitFor()
	await expect(page.getByRole('heading', { name: 'Selection folders' })).toBeVisible()
	const alps = page.locator('.scope-screen__row[data-folder="/Library/Alps"]')
	await expect(alps.getByRole('checkbox')).toBeChecked()
	await expect(page.locator('.scope-screen__row[data-folder="/Library/Beach/Auswahl"]').getByRole('checkbox')).not.toBeChecked()
	const scan = page.getByRole('button', { name: 'Scan 1 folder' })
	await expect(scan).toBeFocused()
	await expect(scan).toHaveCSS('outline-style', 'solid')
	await expect(scan).toHaveCSS('outline-width', '2px')
})
