// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, RAW, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = '/Library'
/** Pairs per folder: RAW + JPEG + XMP sidecar each, in a tree two levels deep; the last folder holds a lone JPEG. */
const PAIRS: Record<string, number> = { Trip: 0, 'Trip/Day 1': 6, 'Trip/Day 2/Morning': 6, 'Trip/Day 3': 6 }
const SINGLE = 'Library/Top.jpg'
// 55 uploads and the server's chunked run took 15 to 30 s on a loaded CI runner, so the test runs on the slow timeout.
const RUN_DONE_TIMEOUT_MS = 60_000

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
	test.slow()
	await createFolder(page, 'Library', user.username)
	await createFolder(page, 'Library/Trip', user.username)
	await createFolder(page, 'Library/Trip/Day 1', user.username)
	await createFolder(page, 'Library/Trip/Day 2', user.username)
	await createFolder(page, 'Library/Trip/Day 2/Morning', user.username)
	await createFolder(page, 'Library/Trip/Day 3', user.username)
	const ids: number[] = []
	const paths: string[] = []
	for (const [folder, pairs] of Object.entries(PAIRS)) {
		for (let index = 1; index <= pairs; index++) {
			const base = `Library/${folder}/IMG_${String(index).padStart(4, '0')}`
			for (const [suffix, content] of [['.cr3', RAW], ['.jpg', JPEG], ['.cr3.xmp', Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"/>')]] as const) {
				ids.push(await upload(page, base + suffix, content, user.username))
				paths.push(base + suffix)
			}
		}
	}
	ids.push(await upload(page, SINGLE, JPEG, user.username))
	paths.push(SINGLE)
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
	await dialog.getByRole('button', { name: 'Move 55 files to trash' }).click()

	await expect(page.getByRole('button', { name: /^Moved 19 photos to trash\./ })).toBeVisible({ timeout: RUN_DONE_TIMEOUT_MS })
	for (const path of paths) {
		expect(await exists(page, path, user.username), path).toBe(false)
	}
})
