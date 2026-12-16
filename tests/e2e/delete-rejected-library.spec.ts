// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, exists } from './files.ts'
import { rejectsRunEnded } from './run-ends.ts'
import { containerShell, logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = 'Library'
const FOLDERS = ['Shoot 01', 'Shoot 02', 'Shoot 03', 'Shoot 04', 'Shoot 05', 'Shoot 06'].map((name) => `${ROOT}/${name}`)
const PAIRS_PER_FOLDER = 4
/** Each picture is a RAW+JPEG pair with an XMP sidecar. */
const FILES_PER_PICTURE = 3
const PICTURES = FOLDERS.length * PAIRS_PER_FOLDER
const FILES = PICTURES * FILES_PER_PICTURE
const RUN = '**/api/v1/library/rejects/run'

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `start-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** The paths of every file of the library: `IMG_n.jpg`, `IMG_n.cr3` and `IMG_n.cr3.xmp` in each folder. */
const libraryPaths = () => FOLDERS.flatMap((folder) => Array.from({ length: PAIRS_PER_FOLDER }, (_, index) => ['jpg', 'cr3', 'cr3.xmp'].map((extension) => `${folder}/IMG_${index + 1}.${extension}`)).flat())

/** Writes the library into the user's files, rejects every photo and points the library at it. */
async function rejectedLibrary(page: Page) {
	const writes = libraryPaths().map((path) => `printf '${path}' > '${path}'`)
	containerShell([`mkdir -p /var/www/html/data/${user.username}/files && cd /var/www/html/data/${user.username}/files`, ...FOLDERS.map((folder) => `mkdir -p '${folder}'`), ...writes].join('\n'))
	occ(['files:scan', user.username])
	const headers = await apiHeaders(page)
	const fileIds: number[] = []
	for (const folder of FOLDERS) {
		const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}` }, headers })
		const { entries } = await listing.json() as { entries: { fileId: number, path: string }[] }
		fileIds.push(...entries.filter(({ path }) => !path.endsWith('.xmp')).map(({ fileId }) => fileId))
	}
	expect(fileIds).toHaveLength(PICTURES * 2)
	const saved = await page.request.put(`${API}/flags`, { data: { flags: fileIds.map((fileId) => ({ fileId, flag: 'rejected', keepRaw: false })) }, headers })
	expect(saved.status()).toBe(200)
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	await page.goto('/index.php/apps/honeycomb/')
}

/** Confirms the delete of every rejected photo of the library. */
async function confirmDelete(page: Page) {
	await page.locator('.folders-screen').getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	await dialog.getByRole('button', { name: `Continue: delete ${PICTURES}` }).click()
	await dialog.getByRole('button', { name: `Move ${FILES} files to trash` }).click()
	await expect(dialog).toBeHidden()
}

/** The original locations of the user's trash bin entries. */
async function trashed(page: Page): Promise<string[]> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${user.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return [...(await trash.text()).matchAll(/<nc:trashbin-original-location>([^<]+)<\/nc:trashbin-original-location>/g)].map(([, path]) => path!).sort()
}

/** Fails the first `count` start requests the way a browser does that sent one on a connection the server had closed: no answer, nothing on the server. */
async function loseStarts(page: Page, count: number): Promise<() => number> {
	let lost = 0
	await page.route(RUN, async (route) => {
		if (route.request().method() === 'POST' && lost < count) {
			lost++
			await route.abort('connectionreset')
			return
		}
		await route.fallback()
	})
	return () => lost
}

// spec: DELETE-005.11, DELETE-005.44, DELETE-005.52
test('a start without an answer is sent once more and moves every rejected file of the folders to the trash bin', async ({ page }) => {
	await rejectedLibrary(page)
	const lost = await loseStarts(page, 1)
	const ended = rejectsRunEnded(page)

	await confirmDelete(page)

	await ended
	expect(lost()).toBe(1)
	const strip = page.getByRole('button', { name: new RegExp(`^Moved ${PICTURES} photos to trash\\.`) })
	await expect(strip).toBeVisible()
	await strip.click()
	const panel = page.getByRole('dialog', { name: 'Moved to trash' })
	await expect(panel.locator('.job-panel__count')).toHaveText(`${PICTURES} of ${PICTURES} photos`)
	await expect(panel.locator('.job-panel__sub')).toContainText(`${FILES} files ·`)
	await expect(panel.locator('.job-panel__folder-count')).toHaveText(FOLDERS.map(() => `${PAIRS_PER_FOLDER} of ${PAIRS_PER_FOLDER}`))
	expect(await trashed(page)).toEqual(libraryPaths().sort())
	for (const path of libraryPaths()) {
		expect(await exists(page, path, user.username), path).toBe(false)
	}
})

// spec: DELETE-005.24, DELETE-005.50, DELETE-005.52
test('a start that never reaches the server names that for every folder and leaves every file in place', async ({ page }, testInfo) => {
	await rejectedLibrary(page)
	const lost = await loseStarts(page, 2)

	await confirmDelete(page)

	const strip = page.getByRole('button', { name: /^Not moved\./ })
	await expect(strip).toBeVisible()
	expect(lost()).toBe(2)
	await strip.click()
	const panel = page.getByRole('dialog', { name: 'Not moved' })
	await expect(panel.locator('.job-panel__cause')).toHaveText(FOLDERS.map(() => `${PAIRS_PER_FOLDER} photos: Could not reach the server, so the delete did not start. Nothing of them moved.`))
	await expect(panel.locator('.job-panel__sub')).toContainText('0 files ·')
	await page.screenshot({ path: testInfo.outputPath('job-panel-start-unreachable.png'), animations: 'disabled' })
	expect(await trashed(page)).toEqual([])
	for (const path of libraryPaths()) {
		expect(await exists(page, path, user.username), path).toBe(true)
	}
})
