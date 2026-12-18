// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { runHashing, showGroups } from './duplicates.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const PAGE = '/index.php/apps/honeycomb/duplicates'
const LIST = /\/apps\/honeycomb\/api\/v1\/duplicates\?/
/** A page of two groups, so three groups take two pages. */
const SMALL_PAGE = '2'

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `paging-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

// spec: DUPLICATES-002.14
test('shows the first page of groups before the next page arrives, then the rest', async ({ page }, testInfo) => {
	for (const folder of ['Photos/Backup', 'Photos/Originals']) {
		await createFolder(page, folder, user.username)
	}
	for (const day of ['10', '11', '12']) {
		for (const folder of ['Backup', 'Originals']) {
			await upload(page, `Photos/${folder}/IMG_00${day}.jpg`, withCaptureTime(JPEG, `2026:11:${day} 10:00:00`), user.username)
		}
	}
	await putSettings(page, { libraryRoots: ['/Photos'] })
	await page.goto(PAGE)
	await page.getByRole('button', { name: 'Scan library' }).click()
	runHashing()

	// The real server answers each page; only the page size is made small, and the second page is held back.
	const asked: string[] = []
	let releaseSecond = (): void => {}
	const secondHeld = new Promise<void>((resolve) => {
		releaseSecond = resolve
	})
	let secondArrived = (): void => {}
	const secondAsked = new Promise<void>((resolve) => {
		secondArrived = resolve
	})
	await page.route(LIST, async (route: Route) => {
		const url = new URL(route.request().url())
		url.searchParams.set('limit', SMALL_PAGE)
		asked.push(`${url.searchParams.get('offset')}/${url.searchParams.get('limit')}`)
		if (url.searchParams.get('offset') !== '0') {
			secondArrived()
			await secondHeld
		}
		await route.continue({ url: url.toString() })
	})
	await page.goto(PAGE)
	await showGroups(page)

	const rows = page.locator('[data-duplicate-group]')
	await secondAsked
	await expect(rows).toHaveCount(2)
	expect(asked).toEqual(['0/2', '2/2'])
	await page.screenshot({ path: testInfo.outputPath('duplicates-first-page.png'), animations: 'disabled' })
	releaseSecond()

	await expect(rows).toHaveCount(3)
	await expect(page.getByRole('tab', { name: /All/ })).toContainText('3')
	expect(asked).toEqual(['0/2', '2/2'])
})

// spec: DUPLICATES-004.9
test('reads Loading groups until the first page arrives', async ({ page }) => {
	await putSettings(page, { libraryRoots: ['/Photos'] })
	let release = (): void => {}
	const held = new Promise<void>((resolve) => {
		release = resolve
	})
	let asked = (): void => {}
	const firstAsked = new Promise<void>((resolve) => {
		asked = resolve
	})
	await page.route(LIST, async (route: Route) => {
		asked()
		await held
		await route.continue()
	})
	await page.goto(PAGE)
	await showGroups(page)

	await firstAsked
	await expect(page.getByText('Loading groups…')).toBeVisible()
	await expect(page.getByText('No copies found.')).toHaveCount(0)
	release()

	await expect(page.getByText('Loading groups…')).toHaveCount(0)
	await expect(page.getByText('No copies found.')).toBeVisible()
})
