// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Response } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const HASHES = '/api/v1/visual-hashes'
const QUALITY_VALUES = '/api/v1/quality-values'
const HASH = /^[0-9a-f]{16}$/
const SOFT = readFileSync('tests/fixtures/images/series-soft.jpg')
const SHARP = readFileSync('tests/fixtures/images/series-sharp.jpg')

/** The answer of the save that brings the rows stored under `path` to `count`, counted from the call; the case's own budget bounds the wait. */
function rowsSaved(page: Page, path: string, count: number): Promise<Response> {
	let stored = 0
	return page.waitForResponse(async (response) => {
		if (!response.url().endsWith(path) || response.request().method() !== 'PUT' || !response.ok()) {
			return false
		}
		const body = await response.json() as { saved: unknown[] }
		stored += body.saved.length
		return stored >= count
	})
}

// spec: SERIES-004.13, SERIES-004.1, SERIES-004.36
test('computes the missing hashes of a folder tree in workers and stores them', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/similarity')
	const folder = `Similarity ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await createFolder(page, `${folder}/2026`)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/2026/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:10'))
	const missing = async () => {
		const answer = await page.request.get(`${API}/visual-hashes/missing`, { params: { path: `/${folder}`, cursor: '', method: 1 }, headers: await apiHeaders(page) })
		expect(answer.status(), await answer.text()).toBe(200)
		return answer.json() as Promise<{ pictures: { path: string }[], nextCursor: string | null }>
	}
	expect((await missing()).pictures.map((picture) => picture.path)).toEqual([`/${folder}/2026/IMG_0002.jpg`, `/${folder}/IMG_0001.jpg`])
	await page.goto('/index.php/apps/honeycomb/similarity')
	const hashed = rowsSaved(page, HASHES, 2)

	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Start' }).click()

	await hashed
	await expect(page.getByText('Done: every photo in the chosen folders has its similarity.')).toBeVisible()
	expect(await missing()).toEqual({ pictures: [], nextCursor: null })
	const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}/2026` }, headers: await apiHeaders(page) })
	const entries = (await listing.json() as { entries: { visualHash: { method: number, hash: string } | null }[] }).entries
	expect(entries[0]!.visualHash).toEqual({ method: 1, hash: expect.stringMatching(HASH) })
})

// spec: SERIES-004.22
test('measures the sharpness of the series members of a folder tree once their hashes are done', async ({ page }, testInfo) => {
	await page.goto('/index.php/apps/honeycomb/similarity')
	const folder = `Sharpness ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await createFolder(page, `${folder}/Burst`)
	await upload(page, `${folder}/Burst/IMG_0001.jpg`, withCaptureTime(SOFT, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/Burst/IMG_0002.jpg`, withCaptureTime(SHARP, '2026:11:10 10:00:01'))
	await upload(page, `${folder}/IMG_0003.jpg`, withCaptureTime(JPEG, '2026:11:10 12:00:00'))
	await page.goto('/index.php/apps/honeycomb/similarity')
	const measured = rowsSaved(page, QUALITY_VALUES, 2)

	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Start' }).click()

	await measured
	await expect(page.getByText('Done: every photo of a series in the chosen folders has its sharpness.')).toBeVisible()
	await expect(page.locator('.similarity-view__counts').nth(1)).toHaveText('To measure2Measured2Failed0Left0')
	await page.locator('.similarity-view__counts').nth(1).scrollIntoViewIfNeeded()
	await page.screenshot({ path: testInfo.outputPath('similarity-sharpness.png'), animations: 'disabled' })
	const listing = await page.request.get(`${API}/entries`, { params: { path: `/${folder}`, subfolders: 1 }, headers: await apiHeaders(page) })
	const entries = (await listing.json() as { entries: { path: string, quality: { method: number, sharpness: number } | null }[] }).entries
	const quality = (name: string) => entries.find((entry) => entry.path.endsWith(name))!.quality
	expect(quality('IMG_0001.jpg')).toEqual({ method: 1, sharpness: expect.any(Number), focusTile: expect.any(Number) })
	expect(quality('IMG_0002.jpg')!.sharpness).toBeGreaterThan(quality('IMG_0001.jpg')!.sharpness)
	expect(quality('IMG_0003.jpg')).toBeNull()
})

// spec: SERIES-004.34, APP-001.32
test('keeps the run going while the cull is shown and back in the view', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/similarity')
	const folder = `Background ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:10'))
	await page.goto('/index.php/apps/honeycomb/similarity')
	const hashed = rowsSaved(page, HASHES, 2)
	const navigation = page.getByRole('navigation', { name: 'honeycomb navigation' })

	await page.getByRole('treeitem', { name: folder }).click()
	await page.getByRole('button', { name: 'Start' }).click()
	await page.getByRole('button', { name: 'Back to the cull' }).click()

	await expect(page.locator('.similarity-view')).toHaveCount(0)
	await expect(navigation.getByRole('button', { name: /Background jobs/ })).toBeVisible()
	await navigation.getByRole('link', { name: 'Similarity', exact: true }).click()
	await hashed
	await expect(page.getByText('Done: every photo in the chosen folders has its similarity.')).toBeVisible()
	await expect(page.locator('[data-folder-row]')).toContainText('Done')
	await expect(page).toHaveURL(/\/apps\/honeycomb\/(#.*)?$/)
})
