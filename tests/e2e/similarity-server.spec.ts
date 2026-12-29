// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { occ } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const JOB = 'OCA\\Honeycomb\\BackgroundJob\\ComputeVisualHashes'
const HASH = /^[0-9a-f]{16}$/

/** Runs the queued hash run of the folder now, as cron would. */
async function runJobOf(path: string): Promise<void> {
	const jobs = JSON.parse(await occ(['background-job:list', `--class=${JOB}`, '--output=json'])) as { id: number, argument: string }[]
	const job = jobs.find(({ argument }) => (JSON.parse(argument) as { path: string }).path === path)
	expect(job, `no ${JOB} job for ${path}`).toBeDefined()
	await occ(['background-job:execute', String(job?.id), '--force-execute'])
}

// spec: SERIES-011.17, SERIES-011.13, SERIES-011.14, SERIES-011.19
test('runs the similarity of a folder on the server and shows it done on the Similarity view', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/similarity')
	const folder = `Server hashes ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await createFolder(page, `${folder}/2026`)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/2026/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:10'))
	await page.goto('/index.php/apps/honeycomb/similarity')
	const card = page.locator('[data-server-runs]')
	await expect(card.getByRole('heading', { name: 'On the server' })).toBeVisible()

	await page.getByRole('treeitem', { name: folder }).click()
	await card.getByRole('button', { name: 'Run on the server' }).click()

	const row = card.locator('[data-server-run]', { hasText: `/${folder}` })
	await expect(row).toContainText('Waiting')
	await runJobOf(`/${folder}`)
	await page.goto('/index.php/apps/honeycomb/similarity')
	await expect(row).toContainText('Hashed 2 photos')
	await expect(card.getByRole('link', { name: 'Series show in the cull' })).toBeVisible()
	await row.scrollIntoViewIfNeeded()
	await page.screenshot({ path: testInfo.outputPath('similarity-server-runs.png'), animations: 'disabled' })
	await page.setViewportSize({ width: 834, height: 1194 })
	await expect(row).toContainText('Hashed 2 photos')
	await page.screenshot({ path: testInfo.outputPath('similarity-server-runs-portrait.png'), animations: 'disabled' })

	const missing = await page.request.get(`${API}/visual-hashes/missing`, { params: { path: `/${folder}`, cursor: '', method: 1 }, headers: await apiHeaders(page) })
	expect(await missing.json()).toEqual({ pictures: [], nextCursor: null })
	const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}/2026` }, headers: await apiHeaders(page) })
	const entries = (await listing.json() as { entries: { visualHash: { method: number, hash: string } | null }[] }).entries
	expect(entries[0]!.visualHash).toEqual({ method: 1, hash: expect.stringMatching(HASH) })
})

// spec: SERIES-011.19
test('lists a photo without a preview as failed, with its coverage, on both viewports', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/similarity')
	const folder = `Server failures ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/IMG_0002.jpg`, Buffer.from('not an image'))
	await page.goto('/index.php/apps/honeycomb/similarity')
	const card = page.locator('[data-server-runs]')
	await page.getByRole('treeitem', { name: folder }).click()
	await card.getByRole('button', { name: 'Run on the server' }).click()
	const row = card.locator('[data-server-run]', { hasText: `/${folder}` })
	await expect(row).toContainText('Waiting')
	await runJobOf(`/${folder}`)
	await page.goto('/index.php/apps/honeycomb/similarity')

	await expect(row).toContainText('Hashed 1 photo · 1 cannot be compared')
	await expect(row.locator('[data-server-run-coverage]')).toHaveText('1 of 2 photos compared')
	await row.getByText('1 photo could not be compared').click()
	await expect(row).toContainText(`/${folder}/IMG_0002.jpg`)
	await expect(card.getByRole('link', { name: 'Series show in the cull' })).toBeVisible()
	await row.scrollIntoViewIfNeeded()
	await page.screenshot({ path: testInfo.outputPath('similarity-server-failures.png'), animations: 'disabled' })
	await page.setViewportSize({ width: 834, height: 1194 })
	await expect(row).toContainText(`/${folder}/IMG_0002.jpg`)
	await page.screenshot({ path: testInfo.outputPath('similarity-server-failures-portrait.png'), animations: 'disabled' })
})
