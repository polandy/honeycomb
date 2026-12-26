// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, entryCount, JPEG, RAW, upload } from './files.ts'
import { rejectsRunEnded } from './run-ends.ts'
import { deleteUser, logIn, occ } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = '/Library'
/** Pairs per folder (RAW + JPEG + XMP sidecar), two levels deep; with the lone JPEG on top, more than one chunk of 10 pictures. */
const PAIRS: Record<string, number> = { 'Trip/Day 1': 4, 'Trip/Day 2/Morning': 4, 'Trip/Day 3': 4 }
/** What each folder still holds once every file is gone: its subfolders. */
const LEFT: Record<string, number> = { Library: 1, 'Library/Trip': 3, 'Library/Trip/Day 1': 0, 'Library/Trip/Day 2': 1, 'Library/Trip/Day 2/Morning': 0, 'Library/Trip/Day 3': 0 }
const SINGLE = 'Library/Top.jpg'
const UPLOADS_AT_ONCE = 10

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `tree-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

// spec: DELETE-005.11, DELETE-005.44
test('a delete of rejected RAW+JPEG pairs in nested folders moves every file to the trash bin', async ({ page }) => {
	await createFolder(page, 'Library', user.username)
	await createFolder(page, 'Library/Trip', user.username)
	await createFolder(page, 'Library/Trip/Day 1', user.username)
	await createFolder(page, 'Library/Trip/Day 2', user.username)
	await createFolder(page, 'Library/Trip/Day 2/Morning', user.username)
	await createFolder(page, 'Library/Trip/Day 3', user.username)
	const files: [string, Buffer][] = [[SINGLE, JPEG]]
	for (const [at, [folder, pairs]] of Object.entries(PAIRS).entries()) {
		for (let index = 1; index <= pairs; index++) {
			// A name of its own per folder: the server makes a second file of one name wait for the next second.
			const base = `Library/${folder}/IMG_${at}${String(index).padStart(3, '0')}`
			files.push([`${base}.cr3`, RAW], [`${base}.jpg`, JPEG], [`${base}.cr3.xmp`, Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"/>')])
		}
	}
	const paths = files.map(([path]) => path)
	const ids: number[] = []
	for (let start = 0; start < files.length; start += UPLOADS_AT_ONCE) {
		ids.push(...await Promise.all(files.slice(start, start + UPLOADS_AT_ONCE).map(([path, content]) => upload(page, path, content, user.username))))
	}
	const rejected = ids.filter((_, index) => !paths[index]!.endsWith('.xmp'))
	const saved = await page.request.put(`${API}/flags`, { data: { flags: rejected.map((fileId) => ({ fileId, flag: 'rejected', keepRaw: false })) }, headers: await apiHeaders(page) })
	expect(saved.status()).toBe(200)

	await putSettings(page, { libraryRoots: [ROOT] })
	await page.goto('/index.php/apps/honeycomb/')
	const list = page.locator('.folders-screen')
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	await dialog.getByRole('button', { name: 'Continue: delete 13' }).click()
	const ended = rejectsRunEnded(page)
	await dialog.getByRole('button', { name: 'Move 37 files to trash' }).click()

	await ended
	await expect(page.getByRole('button', { name: /^Moved 13 photos to trash\./ })).toBeVisible()
	for (const [folder, left] of Object.entries(LEFT)) {
		expect(await entryCount(page, folder, user.username), folder).toBe(left)
	}
})
