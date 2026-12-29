// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRequestContext } from '@playwright/test'

import { expect, request, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { chooseCopyTarget, clearCopyJobs, copyStarted, copyUndone, openCopy, runCopyJobs, seedPhotos } from './copy.ts'
import { cullFolder, putSettings } from './cull.ts'
import { apiHeaders, createFolder, entryCount, etagOf, exists, folderIdOf, JPEG, RAW, trashLocations, upload } from './files.ts'
import { pressBarAction } from './selection-bar.ts'
import { deleteUser, occ, PORT, withoutSampleFiles } from './server.ts'
import { shareWithoutDownload } from './share-without-download.ts'
import { expectDialogFits } from './viewports.ts'

// The fewest photos that make a copy a big job, which shows the strip.
const MANY = 20

withoutSampleFiles()

// A job left queued would hold Copy… for the next test, and an ended one shows its strip in every later spec.
test.afterEach(() => {
	clearCopyJobs()
})

// spec: MOVE-006.31, MOVE-006.35
test('copies one photo into a library folder with a busy button and a toast, and Undo takes it back', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const [source, target] = [`Copy ${id}`, `Copy to ${id}`]
	await createFolder(page, source)
	await createFolder(page, target)
	await upload(page, `${source}/IMG_0001.jpg`, JPEG)
	await upload(page, `${source}/IMG_0001.NEF`, RAW)
	await upload(page, `${source}/IMG_0002.jpg`, JPEG)

	await cullFolder(page, source)
	const dialog = await openCopy(page, ['IMG_0001'], 'Copy 1 photo')
	await pressBarAction(page, 'Copy…')
	await chooseCopyTarget(dialog, target, 'Library')
	await expect(dialog.getByRole('button', { name: 'Copy 2 files' })).toBeEnabled()
	const started = copyStarted(page)
	await dialog.getByRole('button', { name: 'Copy 2 files' }).click()
	await started
	await expect(dialog.getByText('The copy goes on in Nextcloud')).toBeVisible()
	runCopyJobs()

	const toast = page.getByRole('status').filter({ hasText: `1 photo copied to ${target}` })
	await expect(toast).toBeVisible()
	await expect(dialog).toBeHidden()
	await expect(page.locator('.job-strip')).toBeHidden()
	expect(await exists(page, `${target}/IMG_0001.jpg`)).toBe(true)
	expect(await exists(page, `${target}/IMG_0001.NEF`)).toBe(true)
	expect(await exists(page, `${source}/IMG_0001.jpg`)).toBe(true)
	expect(await exists(page, `${source}/IMG_0002.jpg`)).toBe(true)
	await expect(toast.getByRole('button', { name: 'Open folder' })).toBeVisible()

	const undone = copyUndone(page)
	await toast.getByRole('button', { name: 'Undo' }).click()
	await undone
	await expect(page.locator('.job-strip')).toBeHidden()
	runCopyJobs()
	await expect(page.getByRole('status').filter({ hasText: '1 photo taken back to the trash bin' })).toBeVisible()
	expect(await exists(page, `${target}/IMG_0001.jpg`)).toBe(false)
	expect(await exists(page, `${source}/IMG_0001.jpg`)).toBe(true)
	expect(await trashLocations(page)).toContain(`${target}`)
})

// spec: MOVE-006.43
test('copies the sidecar of a rating given just before', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const id = randomUUID().slice(0, 8)
	const [source, target] = [`CopyRated ${id}`, `CopyRated to ${id}`]
	await createFolder(page, source)
	await createFolder(page, target)
	await upload(page, `${source}/IMG_0001.jpg`, JPEG)
	await upload(page, `${source}/IMG_0002.jpg`, JPEG)
	await cullFolder(page, source)
	const dialog = await openCopy(page, ['IMG_0001'], 'Copy 1 photo')
	await page.keyboard.press('4')
	await pressBarAction(page, 'Copy…')
	await chooseCopyTarget(dialog, target, 'Library')
	const started = copyStarted(page)
	await dialog.getByRole('button', { name: /^Copy \d files?$/ }).click()
	await started
	runCopyJobs()

	await expect(page.getByRole('status').filter({ hasText: `1 photo copied to ${target}` })).toBeVisible()
	const copied = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${target}/IMG_0001.jpg.xmp`)
	expect(copied.status()).toBe(200)
	expect(await copied.text()).toMatch(/xmp:Rating(>|=")4/)
})

test.describe('with a library root', () => {
	// A hook, not `finally`: it keeps its own time when the test ran out of it, so no later spec sees the root.
	test.afterEach(async ({ page }) => {
		await putSettings(page, {})
	})

	// spec: MOVE-006.32, MOVE-006.33, MOVE-006.29
	test('copies 20 photos outside the library as a job the reloaded page finds again', async ({ page }) => {
		const id = randomUUID().slice(0, 8)
		const [root, outside] = [`CopyLib ${id}`, `CopyOut ${id}`]
		await seedPhotos(`${root}/Src`, MANY, JPEG)
		await page.goto('/index.php/apps/honeycomb/')
		await createFolder(page, outside)
		await putSettings(page, { libraryRoots: [`/${root}`] })
		await cullFolder(page, `${root}/Src`)
		const dialog = await openCopy(page, 'all', `Copy ${MANY} photos`)
		await pressBarAction(page, 'Copy…')
		await expect(dialog.getByRole('treeitem', { name: outside })).toBeHidden()
		await chooseCopyTarget(dialog, outside, 'All files')
		const started = copyStarted(page)
		await dialog.getByRole('button', { name: `Copy ${MANY} files` }).click()
		await started

		await expect(dialog).toBeHidden()
		const strip = page.locator('.job-strip')
		await expect(strip).toContainText(`Copying to ${outside}`)
		await page.reload()
		await expect(strip).toContainText(`Copying to ${outside}`)
		await strip.click()
		await expect(page.getByRole('dialog', { name: `Copying to ${outside}` }).getByRole('button', { name: 'Stop' })).toBeVisible()
		await page.getByRole('button', { name: 'Collapse' }).click()

		runCopyJobs()
		await expect(strip).toContainText(`Copied to ${outside}`)
		expect(await entryCount(page, outside)).toBe(MANY)
		expect(await entryCount(page, `${root}/Src`)).toBe(MANY)
		await strip.click()
		await page.getByRole('dialog', { name: `Copied to ${outside}` }).getByRole('button', { name: 'Close' }).click()
		await expect(strip).toBeHidden()
		await page.reload()
		await expect(strip).toBeHidden()
	})
})

// spec: MOVE-006.34
test('reports the photos a forced failure left', async ({ page }) => {
	const id = randomUUID().slice(0, 8)
	const [source, target] = [`CopyFail ${id}`, `CopyFail to ${id}`]
	await seedPhotos(source, MANY, JPEG)
	await page.goto('/index.php/apps/honeycomb/')
	await createFolder(page, target)
	await cullFolder(page, source)
	const dialog = await openCopy(page, 'all', `Copy ${MANY} photos`)
	await pressBarAction(page, 'Copy…')
	await chooseCopyTarget(dialog, target, 'Library')
	const started = copyStarted(page)
	await dialog.getByRole('button', { name: `Copy ${MANY} files` }).click()
	await started
	await expect(page.locator('.job-strip')).toBeVisible()
	await page.request.delete(`/remote.php/dav/files/${ADMIN.username}/${source}/IMG_0007.jpg`, { headers: await apiHeaders(page) })
	runCopyJobs()

	const strip = page.locator('.job-strip')
	await expect(strip).toContainText(`Copied to ${target}`)
	await expect(strip).toContainText('1 failed')
	await strip.click()
	const panel = page.getByRole('dialog', { name: `Copied to ${target}` })
	await expect(panel.getByRole('list', { name: 'Photos that failed' })).toContainText('IMG_0007.jpg')
	expect(await entryCount(page, target)).toBe(MANY - 1)
})

// spec: MOVE-006.37
test('the copy dialog names a photo of a share without download and does not copy it', async ({ page }) => {
	const id = randomUUID().slice(0, 8)
	const { sharer, shared } = await shareWithoutDownload(id)
	const target = `CopyOut ${id}`
	await page.goto('/index.php/apps/honeycomb/')
	await createFolder(page, target)
	await cullFolder(page, shared)
	const dialog = await openCopy(page, ['IMG_0001'], 'Copy 1 photo')
	await pressBarAction(page, 'Copy…')
	await chooseCopyTarget(dialog, target, 'Library')

	await expect(dialog).toContainText('1 photo is in a share without download and is not copied.')
	await expect(dialog.getByRole('button', { name: 'Copy 1 file' })).toBeDisabled()
	await expectDialogFits(page, dialog, 'copy-share-without-download')
	await deleteUser(sharer.username, page)
})

// spec: MOVE-006.37, DOWNLOAD-001.19, IMAGES-001.27
test('the server hands out no original of a share without download, by copy, download or full image', async ({ page }) => {
	const id = randomUUID().slice(0, 8)
	const { sharer, shared } = await shareWithoutDownload(id)
	const [target, photo] = [`CopyOut ${id}`, `${shared}/IMG_0001.jpg`]
	await page.goto('/index.php/apps/honeycomb/')
	await createFolder(page, target)
	const [headers, fileId, etag] = [await apiHeaders(page), await folderIdOf(page, photo), await etagOf(page, photo)]
	const app = '/index.php/apps/honeycomb/api/v1'

	const check = await page.request.post(`${app}/download/check`, { headers, data: { pictures: [[fileId]] } })
	expect([check.status(), await check.json()]).toEqual([404, { error: 'image-not-found' }])
	const full = await page.request.get(`${app}/image?fileId=${fileId}&size=0`, { headers })
	expect(full.status()).toBe(200)
	expect((await full.body()).equals(JPEG)).toBe(false)
	const started = await page.request.post(`${app}/copy/jobs`, { headers, data: { target: `/${target}`, what: 'whole', conflict: 'suffix', pictures: [{ files: [{ fileId, etag, kind: 'rendered' }] }] } })
	expect(started.status(), await started.text()).toBe(200)
	runCopyJobs()
	const { id: jobId } = await started.json() as { id: number }
	const job = await page.request.get(`${app}/copy/jobs/${jobId}`, { headers })
	expect(await job.json()).toMatchObject({ state: 'done', photos: [{ result: 'failed', files: [{ reason: 'notPermitted' }] }] })
	expect(await entryCount(page, target)).toBe(0)
	await deleteUser(sharer.username, page)
})

// spec: MOVE-006.30
test('does not let a read-only shared folder be the target', async ({ page }) => {
	const id = randomUUID().slice(0, 8)
	const sharer = { username: `sharer-${id}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', sharer.username], { OC_PASS: sharer.password })
	const api: APIRequestContext = await request.newContext({ baseURL: `http://127.0.0.1:${PORT}`, httpCredentials: { ...sharer, send: 'always' }, extraHTTPHeaders: { 'OCS-APIRequest': 'true' } })
	const shared = `ReadOnly ${id}`
	expect((await api.fetch(`/remote.php/dav/files/${sharer.username}/${shared}`, { method: 'MKCOL' })).status()).toBe(201)
	const share = await api.post('/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json', { data: { path: `/${shared}`, shareWith: ADMIN.username, shareType: 0, permissions: 1 } })
	expect(share.status(), await share.text()).toBe(200)

	await page.goto('/index.php/apps/honeycomb/')
	const source = `CopyRo ${id}`
	await createFolder(page, source)
	await upload(page, `${source}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, source)
	const dialog = await openCopy(page, ['IMG_0001'], 'Copy 1 photo')
	await pressBarAction(page, 'Copy…')
	await dialog.getByRole('radio', { name: 'All files' }).click()
	await dialog.getByRole('treeitem', { name: shared }).click()

	await expect(dialog.locator('.copy-dialog__target')).toContainText('Read only')
	await expect(dialog.getByRole('button', { name: 'Next: what to copy' })).toBeEnabled()
	await dialog.getByRole('button', { name: 'Next: what to copy' }).click()
	await expect(dialog.getByRole('button', { name: 'Copy 1 file' })).toBeDisabled()
	await api.dispose()
})
