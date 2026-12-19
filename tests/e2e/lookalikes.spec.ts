// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { runHashing } from './duplicates.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `lookalikes-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

// spec: DUPLICATES-009.13
test('answers the copy and the similar photo of one photo from a real Nextcloud', async ({ page }) => {
	for (const folder of ['Photos', 'Photos/Trip', 'Photos/Backup', 'Photos/Hike']) {
		await createFolder(page, folder, user.username)
	}
	// The same pixels: the backup has the same bytes, the hike photo another capture second, so it is similar, not a copy.
	const shot = withCaptureTime(JPEG, '2026:11:10 10:00:00')
	const shown = await upload(page, 'Photos/Trip/IMG_0001.jpg', shot, user.username)
	const copy = await upload(page, 'Photos/Backup/IMG_0001.jpg', shot, user.username)
	const similar = await upload(page, 'Photos/Hike/IMG_0002.jpg', withCaptureTime(JPEG, '2026:11:10 12:00:00'), user.username)
	await putSettings(page, { libraryRoots: ['/Photos'] })
	const run = await page.request.post(`${API}/duplicates/run`, { headers: await apiHeaders(page) })
	expect(run.status(), await run.text()).toBeLessThan(300)
	runHashing()

	const response = await page.request.get(`${API}/photos/${shown}/lookalikes`, { params: { scope: 'own,siblings,parent' }, headers: await apiHeaders(page) })

	expect(response.status(), await response.text()).toBe(200)
	const body = await response.json() as { lead: number, copies: { tier: string, copies: { lead: number }[] } | null, similar: { fileId: number, bits: number, folder: string }[] }
	expect(body.lead).toBe(shown)
	expect(body.copies?.tier).toBe('exact')
	expect(body.copies?.copies.map(({ lead }) => lead)).toEqual([shown, copy])
	expect(body.similar).toEqual([expect.objectContaining({ fileId: similar, bits: 0, folder: 'Photos/Hike' })])
})
