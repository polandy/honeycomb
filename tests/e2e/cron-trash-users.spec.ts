// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Browser, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { apiHeaders, createFolder, exists, JPEG, pickLabel, trashLocations, upload } from './files.ts'
import { deleteUser, logIn, occ, runBackgroundJob, withoutSampleFiles } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const FOLDER = 'Shoot'
/** Two new users, two logins and their clean-up take longer than the default test budget. */
const SETUP_TIMEOUT_MS = 90_000

test.describe.configure({ timeout: SETUP_TIMEOUT_MS })
withoutSampleFiles()

type Account = { username: string, password: string, page: Page }

let accounts: Account[] = []

/** A new user logged in on a page of their own that never opens honeycomb, so only cron moves their files. */
async function newAccount(browser: Browser, name: string): Promise<Account> {
	const account = { username: `${name}-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', account.username], { OC_PASS: account.password })
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
	const page = await context.newPage()
	await logIn(page, account)
	await createFolder(page, FOLDER, account.username)
	return { ...account, page }
}

test.beforeEach(async ({ browser }) => {
	accounts = []
	for (const name of ['first', 'second']) {
		accounts.push(await newAccount(browser, name))
	}
})

test.afterEach(async () => {
	for (const { username, page } of accounts) {
		await deleteUser(username, page)
		await page.context().close()
	}
})

/** Each user's file at `path` left their files and lies in their own trash bin. */
async function expectInOwnTrash(path: string): Promise<void> {
	for (const { username, page } of accounts) {
		expect(await exists(page, path, username), `${username} still has ${path}`).toBe(false)
		// Outside a web request the folder is recorded with a leading slash (ADR 0099).
		expect(await trashLocations(page, username), `the trash bin of ${username}`).toContain(`>/${path}<`)
	}
}

// spec: DELETE-005.56
test('one cron run puts the rejected photo of each of two users in that user\'s own trash bin', async () => {
	const path = `${FOLDER}/IMG_0001.jpg`
	for (const { username, page } of accounts) {
		const fileId = await upload(page, path, JPEG, username)
		const headers = await apiHeaders(page)
		const flagged = await page.request.put(`${API}/flags`, { data: { flags: [{ fileId, flag: 'rejected', keepRaw: false }] }, headers })
		expect(flagged.status(), await flagged.text()).toBe(200)
		const listing = await page.request.get(`${API}/entries`, { params: { path: `/${FOLDER}` }, headers })
		const { entries } = await listing.json() as { entries: { fileId: number, etag: string, path: string }[] }
		// The flag may have written a sidecar, which goes with its photo.
		const files = entries.map((entry) => ({ fileId: entry.fileId, etag: entry.etag }))
		const started = await page.request.post(`${API}/library/rejects/run`, { data: { pictures: [{ id: fileId, folder: FOLDER, files, bytes: JPEG.length }] }, headers })
		expect(started.status(), await started.text()).toBe(200)
	}

	runBackgroundJob('TrashRejectedPictures')

	await expectInOwnTrash(path)
	for (const { page } of accounts) {
		const status = await page.request.get(`${API}/library/rejects/run`, { headers: await apiHeaders(page) })
		expect(await status.json()).toMatchObject({ run: { state: 'done' } })
	}
})

// spec: XMP-009.31
test('one cron run puts the orphaned sidecar of each of two users in that user\'s own trash bin', async () => {
	const path = `${FOLDER}/IMG_0002.CR2.xmp`
	for (const { username, page } of accounts) {
		const fileId = await upload(page, path, pickLabel(1), username)
		const headers = await apiHeaders(page)
		const scan = await page.request.get(`${API}/sidecars/orphaned`, { params: { path: `/${FOLDER}`, cursor: '' }, headers })
		const { sidecars } = await scan.json() as { sidecars: { fileId: number }[] }
		expect(sidecars.map((sidecar) => sidecar.fileId)).toEqual([fileId])
		const started = await page.request.post(`${API}/sidecars/orphaned/job`, { data: { path: `/${FOLDER}`, sidecars }, headers })
		expect(started.status(), await started.text()).toBe(200)
	}

	runBackgroundJob('TrashOrphanedSidecars')

	await expectInOwnTrash(path)
	for (const { page } of accounts) {
		const status = await page.request.get(`${API}/sidecars/orphaned/job`, { headers: await apiHeaders(page) })
		expect(await status.json()).toMatchObject({ job: { state: 'done', trashed: 1, skipped: [], left: [] } })
	}
})
