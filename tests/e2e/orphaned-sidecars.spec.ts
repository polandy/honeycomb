// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, etagOf, JPEG, pickLabel, RAW, trashEntry, upload } from './files.ts'
import { occ } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const CRON_JOB = 'OCA\\Honeycomb\\BackgroundJob\\TrashOrphanedSidecars'

// spec: XMP-009.13, XMP-009.11, XMP-009.6, XMP-009.19, XMP-009.20
test('opens from the navigation, lists the orphaned sidecars and moves them to the trash bin once confirmed', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Orphans ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.xmp`, pickLabel(1))
	await upload(page, `${folder}/IMG_0002.CR2.xmp`, pickLabel(1))
	await cullFolder(page, folder)

	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Orphaned sidecars' }).click()
	await expect(page.getByRole('heading', { name: 'Orphaned sidecars' })).toBeVisible()
	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Find orphaned sidecars' }).click()

	await expect(page.locator('.orphaned-sidecars__folder summary')).toHaveText([new RegExp(`^/${folder} – 1 sidecar, `)])
	await page.getByRole('button', { name: 'Move 1 sidecar to trash' }).click()

	await expect(page.locator('#app-content-vue').getByText(/^Moved 1 sidecar to trash · .* freed$/)).toBeVisible()
	await expect(page.getByRole('link', { name: 'Open trash bin' })).toBeVisible()
	await trashEntry(page, `${folder}/IMG_0002.CR2.xmp`)
	await etagOf(page, `${folder}/IMG_0001.xmp`)
})

type Listed = { fileId: number, etag: string, path: string, size: number }

/** The orphaned sidecars the scan lists below `folder`. */
async function listOrphans(page: Page, folder: string): Promise<Listed[]> {
	const scan = await page.request.get(`${API}/sidecars/orphaned`, { params: { path: `/${folder}`, cursor: '' }, headers: await apiHeaders(page) })
	return (await scan.json() as { sidecars: Listed[] }).sidecars
}

/** Starts the server job of `sidecars` through the API, so no page runs it. */
async function startJob(page: Page, folder: string, sidecars: Listed[]): Promise<void> {
	const started = await page.request.post(`${API}/sidecars/orphaned/job`, { data: { path: `/${folder}`, sidecars }, headers: await apiHeaders(page) })
	expect(started.status(), await started.text()).toBe(200)
}

/** A folder with two orphaned sidecars beside a picture with its own. */
async function orphansIn(page: Page): Promise<string> {
	const folder = `Orphans ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await upload(page, `${folder}/IMG_0001.xmp`, pickLabel(1))
	await upload(page, `${folder}/IMG_0002.CR2.xmp`, pickLabel(1))
	await upload(page, `${folder}/IMG_0003.xmp`, pickLabel(1))
	return folder
}

// spec: XMP-009.7, XMP-009.26, XMP-009.29
test('skips a listed sidecar whose RAW file arrived after the confirmation', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/orphaned-sidecars')
	const folder = `Orphans ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	const fileId = await upload(page, `${folder}/IMG_0003.CR2.xmp`, pickLabel(1))
	const listed = await listOrphans(page, folder)
	expect(listed.map((sidecar) => sidecar.fileId)).toEqual([fileId])
	await startJob(page, folder, listed)

	await upload(page, `${folder}/IMG_0003.CR2`, RAW)
	const run = await page.request.post(`${API}/sidecars/orphaned/job/run`, { headers: await apiHeaders(page) })

	expect(await run.json()).toMatchObject({ job: { state: 'done', trashed: 0, skipped: [{ fileId, result: 'notOrphaned' }], left: [] } })
	await etagOf(page, `${folder}/IMG_0003.CR2.xmp`)
	expect((await page.request.delete(`${API}/sidecars/orphaned/job`, { headers: await apiHeaders(page) })).status()).toBe(200)
})

// spec: XMP-009.27, XMP-009.29
test('the move goes on with every page closed: the cron job ends it and the view shows its report', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = await orphansIn(page)
	await startJob(page, folder, await listOrphans(page, folder))
	const context = page.context()
	await page.close()

	const jobs = JSON.parse(occ(['background-job:list', `--class=${CRON_JOB}`, '--output=json'])) as { id: number }[]
	expect(jobs).toHaveLength(1)
	occ(['background-job:execute', String(jobs[0]?.id), '--force-execute'])

	const reopened = await context.newPage()
	await reopened.goto('/index.php/apps/honeycomb/')
	await reopened.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Orphaned sidecars' }).click()
	await expect(reopened.locator('#app-content-vue').getByText(/^Moved 2 sidecars to trash · .* freed$/)).toBeVisible()
	// A move outside a web request records the folder with a leading slash; restore still finds it (ADR 0099).
	await trashEntry(reopened, `/${folder}/IMG_0002.CR2.xmp`)
	await trashEntry(reopened, `/${folder}/IMG_0003.xmp`)
	await etagOf(reopened, `${folder}/IMG_0001.xmp`)
	await reopened.close()
})

// spec: XMP-009.26
test('a reload takes up the running job, moves it to its end and shows the report', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = await orphansIn(page)
	await startJob(page, folder, await listOrphans(page, folder))

	await page.reload()

	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Orphaned sidecars' }).click()
	await expect(page.locator('#app-content-vue').getByText(/^Moved 2 sidecars to trash · .* freed$/)).toBeVisible()
	await trashEntry(page, `${folder}/IMG_0002.CR2.xmp`)
	await trashEntry(page, `${folder}/IMG_0003.xmp`)
})

// spec: XMP-009.25
test('a start without an answer is sent once more and moves the orphaned sidecars to the trash bin', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = await orphansIn(page)
	await cullFolder(page, folder)
	let lost = 0
	await page.route('**/api/v1/sidecars/orphaned/job', async (route) => {
		if (route.request().method() === 'POST' && lost === 0) {
			lost++
			await route.abort('connectionreset')
			return
		}
		await route.fallback()
	})

	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Orphaned sidecars' }).click()
	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Find orphaned sidecars' }).click()
	await page.getByRole('button', { name: 'Move 2 sidecars to trash' }).click()

	await expect(page.locator('#app-content-vue').getByText(/^Moved 2 sidecars to trash · .* freed$/)).toBeVisible()
	expect(lost).toBe(1)
	await trashEntry(page, `${folder}/IMG_0002.CR2.xmp`)
	await trashEntry(page, `${folder}/IMG_0003.xmp`)
	await etagOf(page, `${folder}/IMG_0001.xmp`)
})
