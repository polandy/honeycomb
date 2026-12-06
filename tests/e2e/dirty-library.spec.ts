// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { openFolderPicker, putSettings, resetViewState } from './cull.ts'
import { EMPTY_FOLDERS, GENERATED_PHOTOS, generateDirtyLibrary, NO_DATE_FOLDER, SIDECAR_FOLDER, YEAR_FOLDERS, ZERO_DATE_FOLDER } from './dirty-library.ts'
import { apiHeaders } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ENTRY_CAP = 60_000
const PICTURE_CAP = 20_000
const SKELETON_PHOTOS = 50
const GENERATE_TIMEOUT_MS = 300_000
const LISTING_TIMEOUT_MS = 120_000
const SOUTH = YEAR_FOLDERS.find((folder) => folder.name === 'South')!

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })

const user = { username: `dirty-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
let drainRequests = async (): Promise<void> => {}

// One generated library for the whole file: about 25 s in the shard that runs it, the other shards never make it.
test.beforeAll(() => {
	test.setTimeout(GENERATE_TIMEOUT_MS)
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	generateDirtyLibrary(user.username)
})

test.afterAll(() => {
	occ(['user:delete', user.username])
})

test.beforeEach(async ({ page }) => {
	test.setTimeout(LISTING_TIMEOUT_MS)
	drainRequests = trackRequests(page)
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await putSettings(page, { libraryRoots: [] })
})

// SQLite refuses the user's deletion while a request of the page still writes.
test.afterEach(async () => {
	await drainRequests()
})

/** The tree row of the top-level folder `name` in the picker. */
const row = (page: Page, name: string) => page.getByRole('dialog', { name: 'Choose folders' }).getByRole('treeitem').filter({ has: page.locator('.folder-tree__name').getByText(name, { exact: true }) })

// spec: FOLDERS-005.28
test('summarises the folders of a zero and an absent capture date and lists them', async ({ page }) => {
	await putSettings(page, { libraryRoots: [`/${ZERO_DATE_FOLDER}`, `/${NO_DATE_FOLDER}`] })
	await page.goto('/index.php/apps/honeycomb/')

	const list = page.locator('.folders-screen')
	await expect(list.getByRole('article', { name: ZERO_DATE_FOLDER })).toBeVisible()
	await expect(list.getByRole('article', { name: NO_DATE_FOLDER })).toBeVisible()
	for (const folder of [ZERO_DATE_FOLDER, NO_DATE_FOLDER]) {
		const response = await page.request.get(`${API}/library/folders`, { params: { root: `/${folder}` }, headers: await apiHeaders(page) })
		expect(response.status(), await response.text()).toBe(200)
	}
})

// spec: LISTING-001.6
test('cuts a folder set above the entry cap to the earliest pictures by capture time, the earliest year whole and the latest dropped', async ({ page }) => {
	const response = await page.request.get(`${API}/entries`, { params: { path: '/', subfolders: 'true' }, headers: await apiHeaders(page), timeout: LISTING_TIMEOUT_MS })
	expect(response.status(), await response.text()).toBe(200)
	const { entries, truncated } = await response.json() as { entries: { path: string }[], truncated: boolean }

	const inFolder = (name: string) => entries.filter((entry) => entry.path.startsWith(`/${name}/`)).length

	expect(GENERATED_PHOTOS).toBeGreaterThan(ENTRY_CAP)
	expect(truncated).toBe(true)
	expect(entries.length).toBe(PICTURE_CAP)
	expect(inFolder('South')).toBe(SOUTH.photos)
	// The new user's skeleton photos, dated early, take a few of the places.
	expect(PICTURE_CAP - SOUTH.photos - inFolder('Middle')).toBeLessThan(SKELETON_PHOTOS)
	expect(inFolder('North')).toBe(0)
})

// spec: LISTING-003.25
test('says why Choose is disabled for a folder without photos and for the sidecars alone', async ({ page }) => {
	const picker = await openFolderPicker(page)
	const choose = picker.getByRole('button', { name: 'Choose', exact: true })
	await expect(choose).toBeDisabled()
	await expect(picker.getByText('Tick one or more folders.')).toBeVisible()

	for (const folder of [EMPTY_FOLDERS[0]!, SIDECAR_FOLDER]) {
		await row(page, folder).click()
		await expect(picker.getByText('No photos in the ticked folders.')).toBeVisible()
		await expect(choose).toBeDisabled()
		await row(page, folder).click()
	}
	for (const folder of EMPTY_FOLDERS) {
		await expect(row(page, folder)).toBeVisible()
	}
})

// spec: LISTING-003.25
test('shows the counting state, then the count with a thousands separator, unescaped, and an enabled button', async ({ page }) => {
	const picker = await openFolderPicker(page)
	await picker.getByText('Include subfolders', { exact: true }).click()
	await expect(picker.getByRole('switch', { name: /Include subfolders/ })).toBeChecked()
	for (const folder of YEAR_FOLDERS) {
		await row(page, folder.name).click()
	}

	const status = picker.locator('.folder-picker__count')
	await expect(status).toHaveText('Counting photos…')
	await expect(picker.getByRole('button', { name: /^Cull / })).toBeEnabled({ timeout: LISTING_TIMEOUT_MS })
	await expect(status).toHaveText(/^\d{1,3}(,\d{3})+ photos in \d{3,} folders$/)
	await expect(status).not.toContainText(/&#|&amp;|&lt;|&quot;/)
	await expect(picker.getByText(/^More than 20,000 photos\. honeycomb shows the first 20,000 by capture time/)).toBeVisible()
})
