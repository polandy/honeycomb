// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'

const SETTINGS_URL = '/index.php/apps/honeycomb/api/v1/settings'

/** Resolves once the server took a series write; the toast comes with the edit, the write after it. */
export function seriesSaved(page: Page): Promise<unknown> {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/series') && response.request().method() === 'PUT' && response.ok())
}

/** Resolves once the server took the measured quality values; the sharpest mark shows from the measure, the save comes after it (SERIES-006.15). */
export function qualitySaved(page: Page): Promise<unknown> {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/quality-values') && response.request().method() === 'PUT' && response.ok())
}

/** Resolves once the server stored a sidecar's row of the XMP cache; the rows of embedded XMP come in requests of their own, in any order (XMP-006.16). */
export function sidecarCached(page: Page): Promise<unknown> {
	return page.waitForResponse((response) => {
		const request = response.request()
		return response.url().endsWith('/api/v1/xmp-cache') && request.method() === 'PUT' && response.ok()
			&& (request.postDataJSON() as { entries: { kind: string }[] }).entries.some(({ kind }) => kind === 'sidecar')
	})
}

/** Waits until the grid's stored series have been read: the grid is busy from the render that shows the cells (SERIES-005.30). */
export async function seriesRead(page: Page): Promise<void> {
	await expect(page.getByRole('grid', { name: 'Photos' })).not.toHaveAttribute('aria-busy', 'true')
}

/** Waits until the series compare's photo sizes are those of its grid's current size (SERIES-001.27). */
export async function compareMeasured(compare: Locator): Promise<void> {
	const grid = compare.locator('ul.series-compare')
	// Before the first measurement the cards have their fallback size, which may still move the grid's.
	await expect(grid).toHaveAttribute('data-measured', /x/)
	const size = await grid.evaluate((element) => new Promise<string>((resolve) => {
		const observer = new ResizeObserver(([entry]) => {
			observer.disconnect()
			resolve(`${entry!.contentRect.width}x${entry!.contentRect.height}`)
		})
		observer.observe(element)
	}))
	await expect(grid).toHaveAttribute('data-measured', size)
}

/** Waits until every flag save and sidecar write sent so far has answered, as the save state marks it (XMP-008.22). */
export async function writesSettled(page: Page): Promise<void> {
	await expect(page.locator('.grid-toolbar .save-state')).toHaveAttribute('data-settled', 'true')
}

/** Waits until a modal's focus trap has taken the focus, which it does after the fade-in and which scrolls the modal to its top. */
export async function focusTaken(dialog: Locator): Promise<void> {
	await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
}

/** Closes a modal by Escape once its focus trap has taken the focus: the modal closes on Escape only from then on, after its fade-in. */
export async function closeByEscape(page: Page, dialog: Locator): Promise<void> {
	await focusTaken(dialog)
	await page.keyboard.press('Escape')
	await expect(dialog).toBeHidden()
}

/** Opens the folder picker from the navigation's *Folder* on the loaded app, opening the navigation where it starts closed. */
export async function openFolderPicker(page: Page): Promise<Locator> {
	return (await pickFromNavigation(page)).picker
}

/** Sets the picker's *Include subfolders*, which remembers its last choice between tests. */
export async function setPickerSubfolders(picker: Locator, on: boolean): Promise<void> {
	const subfolders = picker.getByRole('switch', { name: /Include subfolders/ })
	if (await subfolders.isChecked() !== on) {
		await picker.getByText('Include subfolders', { exact: true }).click()
	}
	await expect(subfolders).toBeChecked({ checked: on })
}

/** Waits, up to the test's timeout, until the cull page's start is decided (APP-001.27). */
export async function appSettled(page: Page): Promise<void> {
	await page.locator('#content-vue[data-settled]').waitFor()
}

/** The folder picker, and whether the navigation had to be opened to reach it. */
async function pickFromNavigation(page: Page): Promise<{ picker: Locator, opened: boolean }> {
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	const opened = await toggle.getAttribute('aria-expanded') !== 'true'
	if (opened) {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Folder', exact: true }).click()
	const picker = page.getByRole('dialog', { name: 'Choose folders' })
	await expect(picker).toBeVisible()
	return { picker, opened }
}

/** Stores the digiKam setup note as seen, so it does not cover the first sidecar write of a run (XMP-003.50); the view state is the admin's, shared by every test. */
export async function dismissXmpSetup(page: Page): Promise<void> {
	const stored = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { data: { viewState: { xmp_setup_seen: true } }, headers: await apiHeaders(page) })
	expect(stored.status(), await stored.text()).toBe(200)
}

/** Stores a seen version above every release, so the admin's first visit of a run writes none of its own and no notice covers a test (APP-007.6). */
export async function dismissWhatsNew(page: Page): Promise<void> {
	const stored = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { data: { viewState: { whats_new_seen: '999.0.0' } }, headers: await apiHeaders(page) })
	expect(stored.status(), await stored.text()).toBe(200)
}

/** Opens the app and culls `folder` from the folder picker (with its subfolders on or off when given), a nested one (levels joined by "/") by opening each level above it; the navigation is left as the app started it. */
export async function cullFolder(page: Page, folder: string, subfolders?: boolean): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/')
	const { picker, opened } = await pickFromNavigation(page)
	const levels = folder.split('/')
	const level = (name: string) => picker.getByRole('treeitem').filter({ has: page.locator('.folder-tree__name').getByText(name, { exact: true }) })
	for (const name of levels.slice(0, -1)) {
		await level(name).locator('.folder-tree__twisty').click()
	}
	await (levels.length === 1 ? picker.getByRole('treeitem', { name: folder }) : level(levels.at(-1)!)).click()
	if (subfolders !== undefined) {
		await setPickerSubfolders(picker, subfolders)
	}
	await picker.getByRole('button', { name: /^Cull \S+ photos?$/ }).click()
	await expect(picker).toBeHidden()
	const toggle = page.locator('.app-navigation-toggle')
	if (opened && await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
		await expect(toggle).toHaveAttribute('aria-expanded', 'false')
	}
}

/** Closes the info panel, brings the gesture guide back and sets the first-series hint as seen unless `seriesHintSeen` says otherwise; the view state is the admin's, shared by every test (LOUPE-003). */
export async function resetViewState(page: Page, seriesHintSeen = true, patch: Record<string, unknown> = {}): Promise<void> {
	const reset = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', {
		data: { viewState: { info_panel_open: false, gesture_guide_seen: false, series_hint_seen: seriesHintSeen, reject_hint_seen: true, xmp_setup_seen: true, immich_filters: { family: {} }, ...patch } },
		headers: await apiHeaders(page),
	})
	expect(reset.status(), await reset.text()).toBe(200)
}

/** Resolves once the app has stored the view state, so no write is in flight when a test ends and a later reset is not overwritten; the seen version a first visit stores by itself does not count (APP-007.4). */
export function viewStateSaved(page: Page) {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/view-state') && response.request().method() === 'PUT' && response.request().postData()?.includes('whats_new_seen') !== true && response.ok())
}

/** Resolves once the server has answered a delete, however long it took to move the files. */
export function trashAnswered(page: Page) {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/trash') && response.request().method() === 'POST' && response.ok())
}

/** Resolves once the app has stored a resume position, which the next visit of the folder offers. */
export function positionSaved(page: Page) {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/positions') && response.request().method() === 'PUT' && response.ok())
}

/** Culls a new folder of IMG_0001 and IMG_0002, opens IMG_0001 in the loupe and dismisses the guide unless `keepGuide`; `viewState` is stored before the app reads it. */
export async function openLoupe(page: Page, keepGuide = false, viewState: Record<string, unknown> = {}): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page, true, viewState)
	if (Object.keys(viewState).length > 0) {
		await page.reload()
	}
	const folder = `Loupe ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0002.jpg`, JPEG)

	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()

	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
	await expect(loupe.getByText('1 of 2', { exact: true })).toBeVisible()
	await expect(loupe.getByRole('img', { name: 'IMG_0001' })).toHaveJSProperty('complete', true)

	const guide = loupe.getByRole('dialog', { name: 'How to cull' })
	if (!keepGuide) {
		const saved = viewStateSaved(page)
		await guide.getByRole('button', { name: 'Got it' }).click()
		await expect(guide).toBeHidden()
		await saved
	}
	return loupe
}

/** The settings every test starts from: the defaults, but the flag buttons *Pick, Unflag, Reject* the journeys before the loupe bar drive; `loupe-bar.spec.ts` covers the bar (SETTINGS-001.40). */
export const E2E_SETTINGS = { flagButtons: 'pickUnflagReject' }

/** The settings with the default loupe bar *Undo*, *Reject*, *Next* (LOUPE-002.21). */
export const BAR_SETTINGS = { ...E2E_SETTINGS, flagButtons: 'rejectNext' }

/** The settings stored under their own keys (ADR 0051). */
const SETTINGS_LISTS = ['moveRecent', 'moveFavourites', 'moveJobCodes', 'libraryRoots']

/** Stores the settings for the user whole, lists included, over `E2E_SETTINGS`, which alone puts back the ones every test starts from. */
export async function putSettings(page: Page, settings: Record<string, unknown>): Promise<void> {
	const headers = await apiHeaders(page)
	const object = Object.fromEntries(Object.entries({ ...E2E_SETTINGS, ...settings }).filter(([field]) => !SETTINGS_LISTS.includes(field)))
	const responses = [await page.request.put(SETTINGS_URL, { data: { settings: object }, headers })]
	for (const name of SETTINGS_LISTS) {
		responses.push(await page.request.put(`${SETTINGS_URL}/lists/${name}`, { data: { items: settings[name] ?? [] }, headers }))
	}
	for (const response of responses) {
		expect(response.status(), await response.text()).toBe(200)
	}
}
