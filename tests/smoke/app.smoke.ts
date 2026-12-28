// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { test as base, expect } from '@playwright/test'
import { apiClient, backendTarget, routeContext } from './backend.ts'
import { smokeTarget } from './environment.ts'
import { countsIn } from './numbers.ts'
import { withoutWhatsNew } from './without-whats-new.ts'
import { isBlockedWrite } from './write-guard.ts'

const APP = '/index.php/apps/honeycomb/'
const API = `${APP}api/v1`

/** The page's API client: direct, or through the backend behind an SSO proxy. */
const api = (page: Page) => apiClient(page.request, smokeTarget().url, backendTarget(smokeTarget()))
const COUNT_TIMEOUT_MS = 120_000
const BROKEN_NUMBER = /&#|&amp;|&lt;|&quot;|NaN|undefined|\[object/
const FOLDER_SET_VERSION = 1
// Any grouping separator: comma, dot, apostrophe, a space of any width.
const COUNT_LINE = /^\d[\d,.'\u2019\s\u00a0\u202f]* photos? in \d[\d,.'\u2019\s\u00a0\u202f]* folders?$/u

/** The smoke suite only reads: a write to the app API is aborted and fails the test that sent it. */
const test = base.extend<{ writes: string[] }>({
	writes: [async ({ context, baseURL }, use) => {
		const attempted: string[] = []
		const unsettled: string[] = []
		const unroute = await routeContext(context, { baseUrl: baseURL!, target: backendTarget(smokeTarget()), isWrite: isBlockedWrite, attempted, unsettled })
		await withoutWhatsNew(context)
		await use(attempted)
		await unroute()
		expect(unsettled, 'every write the test started must settle').toEqual([])
		expect(attempted, 'the smoke suite must not write').toEqual([])
	}, { auto: true }],
})

/** The first library root of the account's settings; the cases that read a folder need one. */
async function libraryRoot(page: Page): Promise<string> {
	const response = await api(page).get(`${API}/settings`)
	expect(response.status(), await response.text()).toBe(200)
	const { settings } = await response.json() as { settings?: { libraryRoots?: string[] } }
	const libraryRoots = settings?.libraryRoots
	expect(libraryRoots?.length ?? 0, 'the smoke account needs a library root in the honeycomb settings').toBeGreaterThan(0)
	return libraryRoots![0]!
}

/** Opens the app and waits until its start is decided. */
async function openApp(page: Page, hash = ''): Promise<void> {
	await page.goto(`${APP}${hash}`)
	await page.locator('#content-vue[data-settled]').waitFor()
}

test('answers 200 on the read endpoints', async ({ page }) => {
	await openApp(page)
	const root = await libraryRoot(page)
	for (const [path, params] of [['settings', {}], ['stats', {}], ['view-state', {}], ['library/folders', { root }]] as const) {
		const response = await api(page).get(`${API}/${path}`, { params })
		expect(response.status(), `${path}: ${await response.text()}`).toBe(200)
	}
})

test('shows real numbers on the home page, not an error state', async ({ page }) => {
	await openApp(page)
	const home = page.locator('.folders-screen')
	await expect(home).toBeVisible()
	await expect(home.getByText('Loading the folders…')).toBeHidden({ timeout: COUNT_TIMEOUT_MS })
	await expect(home.getByRole('alert')).toBeHidden()
	await expect(home).toContainText(/\d/)
	await expect(home).not.toContainText(BROKEN_NUMBER)
})

test('shows the statistics with real numbers', async ({ page }) => {
	await page.goto(`${APP}statistics`)
	const hero = page.locator('.statistics-hero')
	await expect(hero.locator('.statistics-hero__value')).toHaveText(/^\d/)
	await expect(page.getByRole('alert')).toBeHidden()
	await expect(page.locator('#content-vue')).not.toContainText(BROKEN_NUMBER)
})

test('opens the folder picker and counts a folder', async ({ page }) => {
	await openApp(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folder', exact: true }).click()
	const picker = page.getByRole('dialog', { name: 'Choose folders' })
	await expect(picker).toBeVisible()
	await picker.getByRole('treeitem').first().click()

	const status = picker.locator('.folder-picker__count')
	await expect(status).toHaveText(COUNT_LINE, { timeout: COUNT_TIMEOUT_MS })
	expect(countsIn((await status.textContent())!), 'the count line holds photos and folders').toHaveLength(2)
	await expect(status).not.toContainText(BROKEN_NUMBER)
})

test('loads the first tile of a cull deep link', async ({ page }) => {
	const root = await libraryRoot(page)
	const folderSet = { v: FOLDER_SET_VERSION, paths: [root], subfolders: true }
	await openApp(page, `#cull=${encodeURIComponent(JSON.stringify(folderSet))}`)
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first()).toBeVisible({ timeout: COUNT_TIMEOUT_MS })
})
