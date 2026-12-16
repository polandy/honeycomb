// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, RAW, upload } from './files.ts'
import { rejectsRunEnded } from './run-ends.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = '/Library'
/** Pairs per folder: RAW + JPEG + XMP sidecar each, in a tree two levels deep; the last folder holds a lone JPEG. */
const PAIRS: Record<string, number> = { Trip: 0, 'Trip/Day 1': 6, 'Trip/Day 2/Morning': 6, 'Trip/Day 3': 6 }
const SINGLE = 'Library/Top.jpg'
const UPLOADS_AT_ONCE = 10

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `tree-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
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
	for (const [folder, pairs] of Object.entries(PAIRS)) {
		for (let index = 1; index <= pairs; index++) {
			const base = `Library/${folder}/IMG_${String(index).padStart(4, '0')}`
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
	await dialog.getByRole('button', { name: 'Continue: delete 19' }).click()
	const ended = rejectsRunEnded(page)
	await dialog.getByRole('button', { name: 'Move 55 files to trash' }).click()

	await ended
	await expect(page.getByRole('button', { name: /^Moved 19 photos to trash\./ })).toBeVisible()
	for (const path of paths) {
		expect(await exists(page, path, user.username), path).toBe(false)
	}
})
