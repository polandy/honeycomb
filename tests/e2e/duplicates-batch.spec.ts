// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { createFolder, exists, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'
const JOB = 'OCA\\Honeycomb\\BackgroundJob\\HashLibraryFiles'
const MOST_PASSES = 8

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `dups-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Runs the queued hashing jobs now, as cron would, until none is left. */
function runHashing(): void {
	for (let pass = 0; pass < MOST_PASSES; pass++) {
		const jobs = JSON.parse(occ(['background-job:list', `--class=${JOB}`, '--output=json'])) as { id: number }[]
		if (jobs.length === 0) {
			return
		}
		occ(['background-job:execute', String(jobs[0]!.id), '--force-execute'])
	}
	throw new Error(`the hashing job was still queued after ${MOST_PASSES} runs`)
}

// spec: DUPLICATES-007.1, DUPLICATES-007.2, DUPLICATES-007.3, DUPLICATES-007.4, DUPLICATES-007.5, DUPLICATES-007.7
test('scans, keeps the copies of the preferred folder and moves the others to the trash bin in one batch', async ({ page }, testInfo) => {
	for (const folder of ['Photos/Backup', 'Photos/Originals']) {
		await createFolder(page, folder, user.username)
	}
	for (const [name, time] of [['IMG_0001.jpg', '2026:11:10 10:00:00'], ['IMG_0002.jpg', '2026:11:11 10:00:00']] as const) {
		for (const folder of ['Backup', 'Originals']) {
			await upload(page, `Photos/${folder}/${name}`, withCaptureTime(JPEG, time), user.username)
		}
	}
	await putSettings(page, { libraryRoots: ['/Photos'], duplicateFolders: ['/Photos/Originals'] })
	await page.goto(PAGE)

	await page.getByRole('button', { name: 'Scan library' }).click()
	runHashing()
	await page.goto(PAGE)

	const rows = page.locator('[data-duplicate-group]')
	await expect(rows).toHaveCount(2)
	await expect(rows.filter({ hasText: 'is in your preferred folder' })).toHaveCount(2)
	await page.getByRole('checkbox', { name: 'Select all suggested' }).check()
	const bar = page.locator('[data-duplicate-batch]')
	await expect(bar).toContainText('Keep suggested in 2 groups')
	await expect(bar).toContainText('2 copies (2 files) to the Nextcloud trash bin')
	await bar.scrollIntoViewIfNeeded()
	await page.screenshot({ path: testInfo.outputPath('duplicates-batch-bar.png'), animations: 'disabled' })

	await bar.getByRole('button', { name: 'Review and move to trash…' }).click()
	const dialog = page.getByRole('dialog')
	await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	expect(await exists(page, 'Photos/Backup/IMG_0001.jpg', user.username)).toBe(true)

	await bar.getByRole('button', { name: 'Review and move to trash…' }).click()
	await dialog.getByRole('button', { name: 'Move 2 copies to trash' }).click()

	await expect(page.locator('[data-cleanup-report]')).toContainText('Cleaned 2 groups, 2 copies')
	for (const name of ['IMG_0001.jpg', 'IMG_0002.jpg']) {
		expect(await exists(page, `Photos/Backup/${name}`, user.username)).toBe(false)
		expect(await exists(page, `Photos/Originals/${name}`, user.username)).toBe(true)
	}
	await page.getByRole('button', { name: 'Restore all' }).click()
	await expect(page.locator('[data-cleanup-report]')).toContainText('Restored 2 copies from the trash bin.')
	expect(await exists(page, 'Photos/Backup/IMG_0001.jpg', user.username)).toBe(true)

	await page.getByRole('link', { name: 'Settings', exact: true }).click()
	const settings = page.getByRole('dialog', { name: 'Settings' })
	await settings.getByRole('link', { name: 'Duplicates' }).click()
	await expect(settings.getByRole('list', { name: 'Preferred folders' })).toContainText('/Photos/Originals')
	await settings.getByRole('list', { name: 'Preferred folders' }).scrollIntoViewIfNeeded()
	await page.screenshot({ path: testInfo.outputPath('duplicates-settings.png'), animations: 'disabled' })
})
