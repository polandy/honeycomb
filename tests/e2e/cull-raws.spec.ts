// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, RAW, upload } from './files.ts'
import { rejectsRunEnded } from './run-ends.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = 'Library'
const TRIP = `${ROOT}/Trip`
const BEACH = `${ROOT}/Beach`
const PHONE = `${ROOT}/Phone`
const VIEWPORTS = [{ name: 'phone', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1180 }, { name: 'desktop', width: 1440, height: 900 }]
const SCHEMES = ['light', 'dark'] as const

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `cullraws-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	occ(['user:delete', user.username])
})

/** Writes Trip (three pairs, the second marked Keep RAW, and a JPEG), Beach (one pair) and Phone (JPEGs only) under one library root. */
async function library(page: Page): Promise<void> {
	for (const folder of [ROOT, TRIP, BEACH, PHONE]) {
		await createFolder(page, folder, user.username)
	}
	const ids = new Map<string, number>()
	for (const path of [`${TRIP}/IMG_1.jpg`, `${TRIP}/IMG_1.cr3`, `${TRIP}/IMG_2.jpg`, `${TRIP}/IMG_2.cr3`, `${TRIP}/IMG_3.jpg`, `${TRIP}/IMG_3.cr3`, `${TRIP}/IMG_4.jpg`, `${BEACH}/B_1.jpg`, `${BEACH}/B_1.cr3`, `${PHONE}/P_1.jpg`, `${PHONE}/P_2.jpg`]) {
		ids.set(path, await upload(page, path, path.endsWith('.cr3') ? RAW : JPEG, user.username))
	}
	const kept = [`${TRIP}/IMG_2.jpg`, `${TRIP}/IMG_2.cr3`].map((path) => ({ fileId: ids.get(path), flag: 'unflagged', keepRaw: true }))
	expect((await page.request.put(`${API}/flags`, { data: { flags: kept }, headers: await apiHeaders(page) })).status()).toBe(200)
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	await page.goto('/index.php/apps/honeycomb/')
}

/** The original locations of the user's trash bin entries. */
async function trashed(page: Page): Promise<string[]> {
	const trash = await page.request.fetch(`/remote.php/dav/trashbin/${user.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return [...(await trash.text()).matchAll(/<nc:trashbin-original-location>([^<]+)<\/nc:trashbin-original-location>/g)].map(([, path]) => path!).sort()
}

/** Culls the folder from *Folders*, picks every photo and returns the card that opens. */
async function cullToTheEnd(page: Page, name: string, photos: number): Promise<Locator> {
	await page.locator('.folders-screen').getByRole('button', { name: `Cull ${name}` }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(photos)
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	for (const cell of await grid.getByRole('gridcell').all()) {
		await cell.click()
	}
	await page.getByRole('button', { name: 'Pick', exact: true }).click()
	const card = page.getByRole('dialog', { name: 'Cull finished' })
	await expect(card).toHaveCSS('opacity', '1')
	return card
}

/** Chooses the RAW radio of the card by its label, which covers the input. */
async function choose(card: Locator, name: string): Promise<void> {
	await card.getByText(name, { exact: true }).click()
	await expect(card.getByRole('radio', { name })).toBeChecked()
}

// spec: FOLDERS-008.26, FOLDERS-008.27, FOLDERS-008.28, FOLDERS-008.34
test('removes the RAWs of the pairs not marked Keep RAW when the folder is marked done, and leaves the Keep RAW pair and the JPEGs', async ({ page }) => {
	await library(page)
	const card = await cullToTheEnd(page, 'Trip', 4)

	await expect(card).toContainText('2 RAWs')
	await expect(card).toContainText('1 Keep RAW')
	const primary = card.getByRole('button', { name: 'Mark folder done' })
	await expect(primary).toBeDisabled()
	await choose(card, 'Remove RAWs')
	const ended = rejectsRunEnded(page)
	await card.getByRole('button', { name: 'Mark done and remove RAWs' }).click()
	await expect(card).toBeHidden()
	await ended

	// A RAW goes with its own sidecar, which the cull wrote for the decision.
	expect(await trashed(page)).toEqual([`${TRIP}/IMG_1.cr3`, `${TRIP}/IMG_1.cr3.xmp`, `${TRIP}/IMG_3.cr3`, `${TRIP}/IMG_3.cr3.xmp`])
	expect(await exists(page, `${TRIP}/IMG_2.cr3`, user.username)).toBe(true)
	for (const jpeg of ['IMG_1', 'IMG_2', 'IMG_3', 'IMG_4']) {
		expect(await exists(page, `${TRIP}/${jpeg}.jpg`, user.username), jpeg).toBe(true)
	}
	await expect(page.locator('.folders-screen').getByRole('article', { name: 'Trip' })).toContainText('Done')
})

// spec: FOLDERS-008.29
test('keeps every RAW when Keep all RAWs is chosen, and the folder is not under RAWs to decide', async ({ page }) => {
	await library(page)
	const card = await cullToTheEnd(page, 'Beach', 1)

	await choose(card, 'Keep all RAWs')
	await card.getByRole('button', { name: 'Mark done and keep RAWs' }).click()
	await expect(card).toBeHidden()

	const list = page.locator('.folders-screen')
	await expect(list.getByRole('article', { name: 'Beach' })).toContainText('Done')
	await expect(list.getByRole('button', { name: /^RAWs to decide/ })).toBeHidden()
	expect(await trashed(page)).toEqual([])
	expect(await exists(page, `${BEACH}/B_1.cr3`, user.username)).toBe(true)
})

// spec: FOLDERS-008.30
test('marks the folder done as before on Decide later, and it shows under RAWs to decide', async ({ page }) => {
	await library(page)
	const card = await cullToTheEnd(page, 'Beach', 1)

	await choose(card, 'Decide later')
	await card.getByRole('button', { name: 'Mark folder done' }).click()
	await expect(card).toBeHidden()

	await expect(page.locator('.folders-screen').getByRole('button', { name: /^RAWs to decide 1/ })).toBeVisible()
	expect(await trashed(page)).toEqual([])
})

// spec: FOLDERS-008.31
test('shows no RAW section for a folder of JPEGs only', async ({ page }) => {
	await library(page)
	const card = await cullToTheEnd(page, 'Phone', 2)

	await expect(card.getByRole('radio')).toHaveCount(0)
	await expect(card.getByRole('button', { name: 'Mark folder done' })).toBeEnabled()
})

// spec: FOLDERS-008.32
test('shows one lock line and no choice while the originals are protected', async ({ page }) => {
	await library(page)
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	await page.reload()
	const card = await cullToTheEnd(page, 'Beach', 1)

	await expect(card).toContainText('Originals are protected: RAWs stay.')
	await expect(card.getByRole('radio')).toHaveCount(0)
	await expect(card.getByRole('button', { name: 'Mark folder done' })).toBeEnabled()
})

// spec: FOLDERS-008.33
test('reviews the photos in the summary and returns to the card', async ({ page }) => {
	await library(page)
	const card = await cullToTheEnd(page, 'Trip', 4)

	await card.getByRole('button', { name: 'Review photos…' }).click()
	const summary = page.getByRole('dialog', { name: /^Remove the RAWs? of/ })
	await expect(summary).toHaveAccessibleName('Remove the RAWs of 2 photos')
	await summary.getByRole('button', { name: 'Cancel' }).click()

	await expect(card).toBeVisible()
	await expect(card).toContainText('2 RAWs')
})

// spec: FOLDERS-008.26
test('screenshots of the card with the RAW section', async ({ page }, testInfo) => {
	await library(page)
	const card = await cullToTheEnd(page, 'Trip', 4)
	for (const viewport of VIEWPORTS) {
		for (const scheme of SCHEMES) {
			await page.setViewportSize(viewport)
			await page.emulateMedia({ colorScheme: scheme })
			await expect(card).toBeVisible()
			await page.screenshot({ path: testInfo.outputPath(`cull-raws-${viewport.width}-${scheme}.png`), animations: 'disabled' })
		}
	}
	await choose(card, 'Remove RAWs')
	await page.screenshot({ path: testInfo.outputPath('cull-raws-chosen-1440-dark.png'), animations: 'disabled' })
})
