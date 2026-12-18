// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, putSettings, resetViewState } from './cull.ts'
import { runHashing, showGroups } from './duplicates.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'
const SECOND = '2026:11:10 10:00:00'

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `burst-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

// spec: DUPLICATES-002.11
test('shows two burst frames of one second as a series in the cull and only their re-export in Duplicates', async ({ page }, testInfo) => {
	for (const folder of ['Photos/Burst', 'Photos/Exports']) {
		await createFolder(page, folder, user.username)
	}
	// The same pixels and second: the frames differ in counter and sub-second, the re-export only in its bytes.
	await upload(page, 'Photos/Burst/DSCF0495.jpg', withCaptureTime(JPEG, SECOND, null, '10'), user.username)
	await upload(page, 'Photos/Burst/DSCF0496.jpg', withCaptureTime(JPEG, SECOND, null, '60'), user.username)
	await upload(page, 'Photos/Exports/DSCF0495.jpg', withCaptureTime(JPEG, SECOND, 1, '10'), user.username)

	await cullFolder(page, 'Photos/Burst')
	await expect(page.getByRole('gridcell')).toHaveCount(2)
	await page.getByRole('button', { name: 'Compare series: 1' }).click()
	await expect(page.getByRole('dialog', { name: 'Compare series 1 of 1 · photo 1 of 2' })).toBeVisible()
	await page.keyboard.press('Escape')

	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
	await page.getByRole('button', { name: 'Scan again' }).click()
	runHashing()
	await page.goto(PAGE)
	await showGroups(page)

	const rows = page.locator('[data-duplicate-group]')
	await expect(rows).toHaveCount(1)
	await expect(rows).toContainText('Same image')
	await expect(rows).toContainText('2 copies')
	await expect(rows).toContainText('Keeps DSCF0495.jpg: is the original')
	await page.screenshot({ path: testInfo.outputPath('duplicates-burst.png'), animations: 'disabled' })

	const answer = await page.request.get('/index.php/apps/honeycomb/api/v1/duplicates', { headers: await apiHeaders(page) })
	const { groups } = await answer.json() as { groups: { copies: { folder: string, files: { name: string }[] }[] }[] }
	expect(groups.map((group) => group.copies.map((copy) => `${copy.folder}/${copy.files[0]!.name}`))).toEqual([['Photos/Burst/DSCF0495.jpg', 'Photos/Exports/DSCF0495.jpg']])
})
