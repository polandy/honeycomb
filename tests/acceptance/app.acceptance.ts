// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { test as base, expect } from '@playwright/test'
import { apiClient, backendTarget, routeContext } from '../smoke/backend.ts'
import { smokeTarget } from '../smoke/environment.ts'
import { acceptanceFolder, largeFolder } from './environment.ts'
import { isUnlistedWrite } from './write-guard.ts'

const APP = '/index.php/apps/honeycomb/'
const API = `${APP}api/v1`

/** The page's API client: direct, or through the backend behind an SSO proxy. */
const api = (page: Page) => apiClient(page, smokeTarget().url, backendTarget(smokeTarget()))
const LISTING_TIMEOUT_MS = 120_000
const FOLDER_SET_VERSION = 1
const SIDECAR_EXTENSION = /\.(xmp|dop|pp3|on1)$/i
const PROBE_KEY = 'gesture_guide_seen'

/** Every write off the allowed list is aborted and fails the test that sent it. */
const test = base.extend<{ writes: string[] }>({
	writes: [async ({ context, baseURL }, use) => {
		const attempted: string[] = []
		await routeContext(context, { baseUrl: baseURL!, target: backendTarget(smokeTarget()), isWrite: isUnlistedWrite, attempted })
		await use(attempted)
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

test('lists the acceptance folder with pairs and its entries', async ({ page }) => {
	const { entries, total } = await listing(page, acceptanceFolder())
	expect(entries.length, 'the acceptance folder must hold photos').toBeGreaterThan(0)
	expect(total).toBeGreaterThanOrEqual(entries.filter(isImage).length)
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

test('refuses a write off the allowed list', async ({ page, writes }) => {
	await page.goto(APP)
	const outcome = await page.evaluate(async (url) => {
		try {
			await fetch(url, { method: 'POST', body: '{}' })
			return 'sent'
		} catch {
			return 'aborted'
		}
	}, `${API}/trash`)
	expect(outcome).toBe('aborted')
	expect(writes).toHaveLength(1)
	writes.length = 0
})
