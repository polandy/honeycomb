// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { test as base, expect } from '@playwright/test'
import { DEFAULT_PAIRING_SETTINGS, pairPictures } from '../../src/logic/pairing.ts'
import { apiClient, backendTarget, routeContext } from '../smoke/backend.ts'
import { smokeTarget } from '../smoke/environment.ts'
import { acceptanceFolder, largeFolder } from './environment.ts'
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
// Every section but *General*, which shows only while an admin protects the originals.
const SETTINGS_SECTIONS = ['File types', 'Folder layout', 'Library', 'Loupe gestures', 'Keyboard', 'Moving photos', 'XMP sidecars', 'Statistics', 'Cache']

/** Every write off the allowed list is aborted and fails the test that sent it. */
const test = base.extend<{ writes: string[] }>({
	writes: [async ({ context, baseURL }, use) => {
		const attempted: string[] = []
		const unroute = await routeContext(context, { baseUrl: baseURL!, target: backendTarget(smokeTarget()), isWrite: isUnlistedWrite, attempted })
		await use(attempted)
		await unroute()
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

test('restores the view state after a change', async ({ page }) => {
	const read = async (): Promise<Record<string, unknown>> => {
		const response = await api(page).get(`${API}/view-state`)
		expect(response.status(), await response.text()).toBe(200)
		return (await response.json() as { viewState: Record<string, unknown> }).viewState
	}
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
