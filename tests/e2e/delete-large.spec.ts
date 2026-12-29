// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Request } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders } from './files.ts'
import { orphanedJobEnded, rejectsRunEnded } from './run-ends.ts'
import { containerShell, deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = 'Photos'
/** The shape of the owner's prod case: a root with subfolders. */
const FOLDERS = ['2024/Alps', '2024/Beach', '2025/City', '2025/Forest/Day 1'].map((name) => `${ROOT}/${name}`)
/** 400 pictures start in more than five parts; a larger run proves no more and costs minutes in three browsers. */
const PER_FOLDER = 100
const PICTURES = FOLDERS.length * PER_FOLDER
/** Each picture is a RAW+JPEG pair with an XMP sidecar. */
const FILES = PICTURES * 3
const ORPHANS_PER_FOLDER = 100
const ORPHANS = FOLDERS.length * ORPHANS_PER_FOLDER
/** The most a start request may carry (DELETE-005.53); a proxy in front of the owner's Apache dropped larger ones. */
const PART_BYTES = 16 * 1024
/** Pixel 9 Pro portrait, a reference device (docs/dev/plan.md). */
const PHONE = { width: 427, height: 952 }
/** The run moves about 30 files a second; the setup writes and scans thousands of files. */
const LARGE_RUN_TIMEOUT_MS = 300_000

test.use({
	storageState: { cookies: [], origins: [] },
	viewport: async ({ browserName }, use) => use(browserName === 'chromium' ? PHONE : { width: 1440, height: 900 }),
	hasTouch: async ({ browserName }, use) => use(browserName === 'chromium'),
	isMobile: async ({ browserName }, use) => use(browserName === 'chromium'),
})
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	test.setTimeout(LARGE_RUN_TIMEOUT_MS)
	user = { username: `large-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Writes `files` (names below each folder, `$i` the number 1…count) into every folder of the user and scans them. */
function writeFiles(count: number, names: string[]) {
	const loops = FOLDERS.map((folder) => `mkdir -p '${folder}' && for i in $(seq 1 ${count}); do ${names.map((name) => `printf "$i" > '${folder}/'"${name}"`).join('; ')}; done`)
	containerShell([`mkdir -p /var/www/html/data/${user.username}/files && cd /var/www/html/data/${user.username}/files`, ...loops].join('\n'))
	occ(['files:scan', user.username])
}

/** Fails every POST to `path` whose body is over 16 KiB the way a proxy's body limit does: no answer, nothing reaches Nextcloud; answers what each POST carried. */
async function limitBodies(page: Page, path: string): Promise<{ bytes: number, part: boolean }[]> {
	const posts: { bytes: number, part: boolean }[] = []
	await page.route(`**${path}`, async (route) => {
		const request: Request = route.request()
		if (request.method() !== 'POST') {
			await route.fallback()
			return
		}
		const body = request.postDataBuffer() ?? Buffer.alloc(0)
		const data = JSON.parse(body.toString('utf8') || '{}') as { runId?: string, part?: boolean }
		posts.push({ bytes: body.length, part: data.runId !== undefined || data.part === true })
		await (body.length > PART_BYTES ? route.abort('connectionreset') : route.fallback())
	})
	return posts
}

/** How many entries the user's trash bin holds. */
async function trashCount(page: Page): Promise<number> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${user.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return [...(await trash.text()).matchAll(/<nc:trashbin-original-location>/g)].length
}

/** How many files are left in the folders, as the app lists them. */
async function filesLeft(page: Page): Promise<number> {
	const headers = await apiHeaders(page)
	let left = 0
	for (const folder of FOLDERS) {
		const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}` }, headers })
		expect(listing.status()).toBe(200)
		left += (await listing.json() as { entries: unknown[] }).entries.length
	}
	return left
}

// spec: DELETE-005.53
test('a delete of 400 rejected pictures across subfolders starts in parts, moves every file to the trash bin and ends green @webkit', async ({ page }, testInfo) => {
	writeFiles(PER_FOLDER, ['IMG_$i.jpg', 'IMG_$i.cr3', 'IMG_$i.cr3.xmp'])
	const headers = await apiHeaders(page)
	const fileIds: number[] = []
	for (const folder of FOLDERS) {
		const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}` }, headers })
		const { entries } = await listing.json() as { entries: { fileId: number, path: string }[] }
		fileIds.push(...entries.filter(({ path }) => !path.endsWith('.xmp')).map(({ fileId }) => fileId))
	}
	expect(fileIds).toHaveLength(PICTURES * 2)
	for (let at = 0; at < fileIds.length; at += 500) {
		const saved = await page.request.put(`${API}/flags`, { data: { flags: fileIds.slice(at, at + 500).map((fileId) => ({ fileId, flag: 'rejected', keepRaw: false })) }, headers })
		expect(saved.status()).toBe(200)
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	await page.goto('/index.php/apps/honeycomb/')
	const posts = await limitBodies(page, '/api/v1/library/rejects/run')
	const ended = rejectsRunEnded(page)

	await page.locator('.folders-screen').getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	await dialog.getByRole('button', { name: `Continue: delete ${PICTURES}` }).click()
	await dialog.getByRole('button', { name: `Move ${FILES.toLocaleString('en-US')} files to trash` }).click()
	await expect(dialog).toBeHidden()
	await ended

	expect(posts.length).toBeGreaterThan(5)
	expect(posts.map(({ part }) => part)).toEqual([false, ...posts.slice(1).map(() => true)])
	expect(posts.every(({ bytes }) => bytes <= PART_BYTES)).toBe(true)
	const strip = page.getByRole('button', { name: new RegExp(`^Moved ${PICTURES} photos to trash\\.`) })
	await expect(strip).toBeVisible()
	await strip.click()
	const panel = page.getByRole('dialog', { name: 'Moved to trash' })
	await expect(panel.locator('.job-panel__count')).toHaveText(`${PICTURES} of ${PICTURES} photos`)
	await expect(panel.locator('.job-panel__sub')).toContainText(`${FILES.toLocaleString('en-US')} files ·`)
	await expect(panel.locator('.job-panel__folder-count')).toHaveText(FOLDERS.map(() => `${PER_FOLDER} of ${PER_FOLDER}`))
	await expect(panel.getByRole('button', { name: `Restore ${PICTURES}` })).toBeVisible()
	await page.screenshot({ path: testInfo.outputPath(`large-delete-end-panel-${testInfo.project.name}.png`), animations: 'disabled' })
	expect(await trashCount(page)).toBe(FILES)
	expect(await filesLeft(page)).toBe(0)
})

test.describe('orphaned sidecars', () => {
	test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false })

	// spec: XMP-009.25
	test('a move of 400 orphaned sidecars across subfolders starts in parts and moves every one to the trash bin @webkit', async ({ page }, testInfo) => {
		writeFiles(ORPHANS_PER_FOLDER, ['IMG_$i.cr3.xmp'])
		await page.goto('/index.php/apps/honeycomb/')
		const posts = await limitBodies(page, '/api/v1/sidecars/orphaned/job')

		await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Orphaned sidecars' }).click()
		await page.getByRole('treeitem', { name: ROOT }).click()
		await page.getByRole('button', { name: 'Find orphaned sidecars' }).click()
		const ended = orphanedJobEnded(page)
		await page.getByRole('button', { name: `Move ${ORPHANS} sidecars to trash` }).click()
		await ended

		await expect(page.locator('#app-content-vue').getByText(new RegExp(`^Moved ${ORPHANS} sidecars to trash · .* freed$`))).toBeVisible()
		expect(posts.length).toBeGreaterThan(2)
		expect(posts.map(({ part }) => part)).toEqual([false, ...posts.slice(1).map(() => true)])
		expect(posts.every(({ bytes }) => bytes <= PART_BYTES)).toBe(true)
		await page.screenshot({ path: testInfo.outputPath(`large-orphans-end-${testInfo.project.name}.png`), animations: 'disabled' })
		expect(await trashCount(page)).toBe(ORPHANS)
		expect(await filesLeft(page)).toBe(0)
	})
})
