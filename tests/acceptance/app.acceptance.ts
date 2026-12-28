// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { test as base, expect } from '@playwright/test'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../src/logic/pairing.ts'
import { SERIES_HINT_OPEN } from '../../src/series/series-hint.ts'
import { apiClient, backendTarget, routeContext } from '../smoke/backend.ts'
import { smokeTarget } from '../smoke/environment.ts'
import { withoutWhatsNew } from '../smoke/without-whats-new.ts'
import { acceptanceFolder, largeFolder } from './environment.ts'
import { SETTINGS_SECTIONS } from './settings-sections.ts'
import { isUnlistedWrite } from './write-guard.ts'

const APP = '/index.php/apps/honeycomb/'
const API = `${APP}api/v1`
// The same API under pretty URLs, the form the app calls when the instance has them.
const PRETTY_API = '/apps/honeycomb/api/v1'

/** The page's API client: direct, or through the backend behind an SSO proxy. */
const api = (page: Page) => apiClient(page.request, smokeTarget().url, backendTarget(smokeTarget()))
const LISTING_TIMEOUT_MS = 120_000
const FOLDER_SET_VERSION = 1
const SIDECAR_EXTENSION = /\.(xmp|dop|pp3|on1)$/i
const PROBE_KEY = 'gesture_guide_seen'
// Scrolling up this far shows the hidden toolbar again (bar-visibility.ts: 24 px of travel).
const BAR_HIDDEN_CLASS = 'grid-screen__bar--hidden'
const BAR_HIDDEN = new RegExp(BAR_HIDDEN_CLASS)
// The toolbar hides on scroll below this width (APP-006).
const BAR_HIDING_MAX_WIDTH = 1024
// Clear of the toolbar's height and of the bottom, where it keeps its state.
const BAR_HIDING_SCROLL_PX = 400
const BAR_REVEAL_STEP_PX = 60
const BROWSE_POSITION_KEY = 'browse_position'

/** Every write off the allowed list is aborted and fails the test that sent it; the Browse position is put back after every test, failed or not. */
const test = base.extend<{ writes: string[], browsePosition: void }>({
	browsePosition: [async ({ page }, use) => {
		const before = (await viewState(page))[BROWSE_POSITION_KEY] ?? null
		try {
			await use()
		} finally {
			const response = await api(page).put(`${API}/view-state`, { data: { viewState: { [BROWSE_POSITION_KEY]: before } } })
			expect(response.status(), await response.text()).toBe(200)
		}
	}, { auto: true }],
	writes: [async ({ context, baseURL }, use) => {
		const attempted: string[] = []
		const escaped: string[] = []
		const unsettled: string[] = []
		const unroute = await routeContext(context, { baseUrl: baseURL!, target: backendTarget(smokeTarget()), isWrite: isUnlistedWrite, attempted, escaped, unsettled })
		await withoutWhatsNew(context)
		await use(attempted)
		await unroute()
		expect(unsettled, 'every write the test started must settle').toEqual([])
		expect(escaped, 'every request of the page must pass the test route').toEqual([])
		expect(attempted, 'the acceptance suite must not send a write off the allowed list').toEqual([])
	}, { auto: true }],
})

interface ListedEntry { fileId: number, path: string, flag: string | null, keepRaw: boolean | null }

/** Sidecars are listed beside the photos; only the image entries count as pictures. */
const isImage = (entry: ListedEntry): boolean => !SIDECAR_EXTENSION.test(entry.path)

async function listing(page: Page, path: string): Promise<{ entries: ListedEntry[], truncated: boolean, total: number }> {
	const response = await api(page).get(`${API}/entries`, { params: { path, subfolders: 'true' }, timeout: LISTING_TIMEOUT_MS })
	expect(response.status(), await response.text()).toBe(200)
	return await response.json() as { entries: ListedEntry[], truncated: boolean, total: number }
}

async function openCull(page: Page, path: string): Promise<void> {
	const folderSet = { v: FOLDER_SET_VERSION, paths: [path], subfolders: true }
	await page.goto(`${APP}#cull=${encodeURIComponent(JSON.stringify(folderSet))}`)
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first()).toBeVisible({ timeout: LISTING_TIMEOUT_MS })
}

test('opens a cull from a deep link of the acceptance folder', async ({ page }) => {
	await openCull(page, acceptanceFolder())
})

test('lists the acceptance folder with its pictures counted as the app pairs them', async ({ page }) => {
	const { entries, truncated, total } = await listing(page, acceptanceFolder())
	expect(entries.length, 'the acceptance folder must hold photos').toBeGreaterThan(0)
	// A listing without pairing parameters is paired with the defaults, on the server as here.
	const pictures = pairPictures(entries, DEFAULT_PAIRING_SETTINGS).length
	if (truncated) {
		expect(total).toBeGreaterThan(pictures)
	} else {
		expect(total, 'total counts a RAW+JPEG pair once').toBe(pictures)
	}
})

test('cuts a very large folder at the cap and says so', async ({ page }) => {
	const folder = largeFolder()
	test.skip(folder === null, 'HONEYCOMB_ACCEPTANCE_LARGE_FOLDER is not set')
	const { truncated, total } = await listing(page, folder!)
	expect(truncated, 'a folder over the cap must be reported as cut').toBe(true)
	expect(total).toBeGreaterThan(20_000)
})

test('restores a flag after a pick', async ({ page }) => {
	const { entries } = await listing(page, acceptanceFolder())
	const entry = entries.find(isImage)
	expect(entry, 'the acceptance folder must hold an image entry').toBeDefined()
	const before = { fileId: entry!.fileId, flag: entry!.flag ?? 'unflagged', keepRaw: entry!.keepRaw ?? false }
	const reread = async (): Promise<ListedEntry> => (await listing(page, acceptanceFolder())).entries.find((e) => e.fileId === entry!.fileId)!
	const put = async (flag: string): Promise<void> => {
		const response = await api(page).put(`${API}/flags`, { data: { flags: [{ ...before, flag }] } })
		expect(response.status(), await response.text()).toBe(200)
	}
	const changed = before.flag === 'picked' ? 'rejected' : 'picked'
	try {
		await put(changed)
		expect((await reread()).flag).toBe(changed)
	} finally {
		await put(before.flag)
	}
	const after = await reread()
	expect(after.flag ?? 'unflagged', 'the flag must be back to its prior value').toBe(before.flag)
	expect(after.keepRaw ?? false).toBe(before.keepRaw)
})

async function viewState(page: Page): Promise<Record<string, unknown>> {
	const response = await api(page).get(`${API}/view-state`)
	expect(response.status(), await response.text()).toBe(200)
	return (await response.json() as { viewState: Record<string, unknown> }).viewState
}

test('restores the view state after a change', async ({ page }) => {
	const read = async (): Promise<Record<string, unknown>> => await viewState(page)
	const put = async (value: unknown): Promise<void> => {
		const response = await api(page).put(`${API}/view-state`, { data: { viewState: { [PROBE_KEY]: value } } })
		expect(response.status(), await response.text()).toBe(200)
	}
	const before = (await read())[PROBE_KEY] ?? null
	const changed = before !== true
	try {
		await put(changed)
		expect((await read())[PROBE_KEY]).toBe(changed)
	} finally {
		// A never-stored key cannot be unset; false reads the same in the app.
		await put(before ?? false)
	}
	expect((await read())[PROBE_KEY] ?? false, 'the view state must be back to its prior value').toBe(before ?? false)
})

test('opens every settings section and changes nothing', async ({ page }) => {
	await page.goto(APP)
	await page.locator('#content-vue[data-settled]').waitFor()
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Settings', exact: true }).click()
	const settings = page.getByRole('dialog', { name: 'Settings' })
	await expect(settings).toBeVisible()
	// By role and name: the dialog's side navigation is not there on a phone or a tablet.
	const general = await settings.getByRole('region', { name: 'General', exact: true }).count()
	await expect(settings.getByRole('region')).toHaveCount(SETTINGS_SECTIONS.length + general)
	for (const name of SETTINGS_SECTIONS) {
		const section = settings.getByRole('region', { name, exact: true })
		await section.scrollIntoViewIfNeeded()
		await expect(section.getByRole('heading', { name, exact: true })).toBeVisible()
	}
})

for (const [form, api] of [['with the front controller', API], ['under pretty URLs', PRETTY_API]] as const) {
	test(`refuses a write off the allowed list ${form}`, async ({ page, writes }) => {
		await page.goto(APP)
		const outcome = await page.evaluate(async (url) => {
			try {
				await fetch(url, { method: 'POST', body: '{}' })
				return 'sent'
			} catch {
				return 'aborted'
			}
		}, `${api}/trash`)
		expect(outcome).toBe('aborted')
		expect(writes).toEqual([expect.stringMatching(new RegExp(`^POST https?://[^/]+(/[^/]+)*${api}/trash$`))])
		writes.length = 0
	})
}

/** The navigation of the open page, opened on a phone or a tablet. */
async function showNavigation(page: Page) {
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	return page.getByRole('navigation', { name: 'honeycomb navigation' })
}

/** Opens the app settled, with its navigation open. */
async function openNavigation(page: Page) {
	await page.goto(APP)
	await page.locator('#content-vue[data-settled]').waitFor()
	return await showNavigation(page)
}

/** Shows the toolbar again when the grid's scroll hid it (APP-006): a small step up brings it back, the grid stays where it is. */
async function revealBar(page: Page): Promise<void> {
	const bar = page.locator('.grid-screen__bar')
	if (await bar.evaluate((element, hidden) => element.classList.contains(hidden), BAR_HIDDEN_CLASS)) {
		await page.locator('.photo-grid__scroller').evaluate((element, step) => {
			element.scrollTop -= step
		}, BAR_REVEAL_STEP_PX)
		await expect(bar).not.toHaveClass(BAR_HIDDEN)
	}
}

/** Switches the grid's view by the navigation's entry. */
async function switchTo(page: Page, view: 'Browse' | 'Cull') {
	await revealBar(page)
	const navigation = await showNavigation(page)
	await navigation.getByRole('link', { name: view, exact: true }).click()
}

/** Opens Browse from the navigation at the acceptance folder with its subfolders, whatever Browse position the account had stored; the `browsePosition` fixture puts that back. */
async function openBrowse(page: Page): Promise<void> {
	const position = { path: `/${acceptanceFolder()}`, subfolders: true, fileId: null }
	const response = await api(page).put(`${API}/view-state`, { data: { viewState: { [BROWSE_POSITION_KEY]: position } } })
	expect(response.status(), await response.text()).toBe(200)
	const navigation = await openNavigation(page)
	await navigation.getByRole('link', { name: 'Browse', exact: true }).click()
}

/** Opens the grid by `open` and its first photo in the loupe, the how-to-cull guide dismissed. */
async function openLoupe(page: Page, open: (page: Page) => Promise<void>) {
	const guideSeen = (await viewState(page))[PROBE_KEY]
	await open(page)
	const grid = page.getByRole('grid', { name: 'Photos' })
	await grid.getByRole('gridcell').first().click({ timeout: LISTING_TIMEOUT_MS })
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe).toBeVisible()
	if (guideSeen !== true) {
		await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	}
	return { grid, loupe }
}

/** Steps past the last photo and returns the end card, the dialog titled by its "End of …" line. */
async function openEndCard(page: Page, loupe: Locator) {
	await page.keyboard.press('End')
	await page.keyboard.press('ArrowRight')
	const card = loupe.getByRole('dialog', { name: /^End of / })
	await expect(card).toBeVisible()
	return card
}

test('steps past the last photo of a Browse folder and back to the last photo by the end card', async ({ page }) => {
	const { grid, loupe } = await openLoupe(page, openBrowse)
	const card = await openEndCard(page, loupe)
	await card.getByRole('button', { name: 'Back to the last photo' }).click()
	await expect(card).toBeHidden()
	await expect(loupe).toBeVisible()
	// The last photo may sit in a series whose first-series hint is unseen; Esc dismisses it before it closes the loupe (LOUPE-001.26).
	// The series may wait for the folder's visual hashes, so this is bounded like the listing (LOUPE-001.46).
	await expect(loupe).toHaveAttribute('data-series-hint', /./, { timeout: LISTING_TIMEOUT_MS })
	const hint = loupe.getByRole('dialog', { name: 'Series hint' })
	if (await loupe.getAttribute('data-series-hint') === SERIES_HINT_OPEN) {
		await hint.getByRole('button', { name: 'Got it' }).click()
		await expect(hint).toBeHidden()
	}
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await expect(grid.getByRole('gridcell').first()).toBeVisible()
})

test('opens the loupe ⋯ menu and lists its entries', async ({ page }) => {
	const { loupe } = await openLoupe(page, openBrowse)
	const more = loupe.getByRole('button', { name: 'More', exact: true })
	await more.click()
	await expect(more).toHaveAttribute('aria-expanded', 'true')
	await expect(page.getByRole('menuitem', { name: 'Download this photo' })).toBeVisible()
	await expect(page.getByRole('menuitem', { name: 'Move this photo' })).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(more).toHaveAttribute('aria-expanded', 'false')
	await expect(loupe).toBeVisible()
})

test('offers Mark done on the end card of a folder with subfolders', async ({ page }) => {
	const { loupe } = await openLoupe(page, (opened) => openCull(opened, acceptanceFolder()))
	const card = await openEndCard(page, loupe)
	// A done folder offers Reopen in place of Mark done (BROWSE-003); wait for either offer before looking which.
	await expect(card.getByRole('button', { name: /^(Mark done|Reopen)/ }).first()).toBeVisible()
	test.skip(await card.getByRole('button', { name: /^Reopen/ }).isVisible(), 'the acceptance folder is already done, so no Mark done offer')
	// The primary is Mark done, or Mark done and open next when a next folder follows.
	await expect(card.getByRole('button', { name: /^Mark done/ }).first()).toBeVisible()
	await expect(card.getByRole('button', { name: 'Back to the last photo' })).toBeVisible()
})

test('switches the acceptance folder from Cull to Browse and back', async ({ page }) => {
	await openCull(page, acceptanceFolder())
	const progress = page.locator('#app-content-vue .cull-progress')
	await expect(progress).toBeVisible()
	await switchTo(page, 'Browse')
	await expect(page.getByText('Browse view: every photo, stays on the photo')).toBeVisible()
	await expect(progress).toHaveCount(0)
	// A long walk leaves the grid scrolled down, with the toolbar hidden on a phone (APP-006).
	await page.locator('.photo-grid__scroller').evaluate((element, distance) => {
		element.scrollTop = distance
	}, BAR_HIDING_SCROLL_PX)
	if (page.viewportSize()!.width < BAR_HIDING_MAX_WIDTH) {
		await expect(page.locator('.grid-screen__bar')).toHaveClass(BAR_HIDDEN)
	}
	await switchTo(page, 'Cull')
	await expect(progress).toBeVisible()
})

test('switches the Browse view to Cull', async ({ page }) => {
	await openBrowse(page)
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first()).toBeVisible({ timeout: LISTING_TIMEOUT_MS })
	await expect(page.locator('#app-content-vue .cull-progress')).toHaveCount(0)
	await switchTo(page, 'Cull')
	await expect(page.locator('#app-content-vue .cull-progress')).toBeVisible()
})
