// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, positionSaved, putSettings, resetViewState, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, pickLabel, upload } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { openNavigation, switchView } from './view-switch.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = 'Library'
const FOLDER = 'Alps'
const STEPS = 20
const PHOTOS = Array.from({ length: STEPS + 1 }, (_, index) => `IMG_${String(index + 1).padStart(4, '0')}`)
const SIDECAR = `${ROOT}/${FOLDER}/${PHOTOS[0]}.jpg.xmp`
/** The endpoints that store a decision, a sidecar or a position. */
const WRITES = /\/api\/v1\/(flags|sidecars|positions|series)$/
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 900 } },
	'ipad-mini-portrait': { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
const writes: string[] = []
let fileIds: number[] = []

test.beforeEach(async ({ page }) => {
	writes.length = 0
	user = { username: `viewing-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, ROOT, user.username)
	await createFolder(page, `${ROOT}/${FOLDER}`, user.username)
	fileIds = await Promise.all(PHOTOS.map((name) => upload(page, `${ROOT}/${FOLDER}/${name}.jpg`, JPEG, user.username)))
	await upload(page, SIDECAR, pickLabel(1), user.username)
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	page.on('request', (request) => {
		const path = new URL(request.url()).pathname
		if (request.method() !== 'GET' && WRITES.test(path)) {
			writes.push(`${request.method()} ${path.slice(path.lastIndexOf('/') + 1)}`)
		}
	})
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Opens Browse on the library's one folder. */
async function openBrowse(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: `More for ${FOLDER}` })).toBeVisible()
	await appSettled(page)
	await switchView(page, 'Browse')
	await expect(page.locator('.grid-toolbar__count')).toContainText(`${PHOTOS.length} photos · 1 decided`)
}

/** The text of the user's file, null when there is none. */
async function textOf(page: Page, path: string): Promise<string | null> {
	const answer = await page.request.get(`/remote.php/dav/files/${user.username}/${path}`)
	return answer.status() === 404 ? null : answer.text()
}

/** Resolves once the server took the Browse position at the file. */
function browsePositionSaved(page: Page, fileId: number) {
	return page.waitForResponse((response) => response.url().endsWith('/api/v1/view-state') && response.request().method() === 'PUT' && response.request().postDataJSON().viewState.browse_position?.fileId === fileId && response.ok())
}

/** The user's counters by name, summed over the days. */
async function counters(page: Page): Promise<Record<string, number>> {
	const answer = await page.request.get(`${API}/stats`, { headers: await apiHeaders(page) })
	const { counters: rows } = await answer.json() as { counters: { metric: string, value: number }[] }
	const sums: Record<string, number> = {}
	rows.forEach(({ metric, value }) => (sums[metric] = (sums[metric] ?? 0) + value))
	return sums
}

/** The folder sets the server holds a resume position of. */
async function positions(page: Page) {
	const answer = await page.request.get(`${API}/positions`, { headers: await apiHeaders(page) })
	const { positions: rows } = await answer.json() as { positions: { folderSet: { paths: string[] }, fileId: number }[] }
	return rows.map(({ folderSet, fileId }) => ({ paths: folderSet.paths, fileId }))
}

/** Asserts that the page does not scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

/** Presses a digit as a keyboard with Caps Lock on sends it; Playwright's keyboard has no lock state. */
async function pressWithCapsLock(page: Page, key: string) {
	await page.evaluate((pressed) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: pressed, code: `Digit${pressed}`, modifierCapsLock: true, bubbles: true, cancelable: true })), key)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-002.13, DECISIONS-002.21
		test('looking through 20 photos writes no sidecar, decision, active time or resume position; a decision does', async ({ page }) => {
			await openBrowse(page)
			const before = { counters: await counters(page), sidecar: await textOf(page, SIDECAR) }
			const rested = browsePositionSaved(page, fileIds.at(-1)!)
			await page.getByRole('gridcell', { name: new RegExp(`^${PHOTOS[0]}`) }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			for (const photo of PHOTOS.slice(1)) {
				await page.keyboard.press('ArrowRight')
				await expect(loupe.getByRole('heading', { name: photo })).toBeVisible()
			}
			await page.keyboard.press('z')
			await page.keyboard.press('z')
			await page.keyboard.press('Escape')
			await expect(loupe).toBeHidden()
			await switchView(page, 'Cull')
			await expect(page.locator('.cull-progress')).toBeVisible()
			await switchView(page, 'Browse')
			await expect(page.locator('.grid-toolbar__count')).toContainText('1 decided')

			// The Browse position is written last, after the focus rested, so every write of the viewing went out before.
			await rested
			await writesSettled(page)
			expect(writes).toEqual([])
			expect(await positions(page)).toEqual([])
			expect({ counters: await counters(page), sidecar: await textOf(page, SIDECAR) }).toEqual(before)
			await expect((await openNavigation(page)).getByText('photos decided')).toHaveCount(0)
			await expectNoSidewaysScroll(page)

			// The same recorder and counters see the first decision.
			await page.getByRole('gridcell', { name: new RegExp(`^${PHOTOS[1]}`) }).focus()
			await page.keyboard.press('p')
			await expect(page.locator('.grid-toolbar__count')).toContainText('2 decided')
			await writesSettled(page)
			expect(writes).toContain('PUT flags')
			expect((await counters(page)).pictures_decided).toBe((before.counters.pictures_decided ?? 0) + 1)
			expect(await positions(page)).toEqual([])
		})

		// spec: DECISIONS-002.22
		test('the switch to Cull and a decision store the resume position, which Recent lists', async ({ page }, testInfo) => {
			await openBrowse(page)
			await switchView(page, 'Cull')
			await expect(page.locator('.cull-progress')).toBeVisible()
			await page.getByRole('gridcell', { name: new RegExp(`^${PHOTOS[2]}`) }).focus()
			const saved = positionSaved(page)
			await page.keyboard.press('p')
			await saved

			expect(await positions(page)).toEqual([{ paths: [`/${ROOT}/${FOLDER}`], fileId: fileIds[2] }])
			await expect((await openNavigation(page)).getByRole('link', { name: FOLDER }).filter({ hasText: `2 of ${PHOTOS.length} photos decided` })).toBeVisible()
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath(`browse-to-cull-${name}.png`) })
		})

		// spec: BROWSE-002.9, KEYS-001.18
		test('a digit with Caps Lock on rates the focused photo and focuses the next one', async ({ page }) => {
			await openBrowse(page)
			await page.getByRole('gridcell', { name: new RegExp(`^${PHOTOS[3]}`) }).focus()

			await pressWithCapsLock(page, '3')

			await expect(page.getByRole('gridcell', { name: new RegExp(`^${PHOTOS[4]}`) })).toBeFocused()
			await writesSettled(page)
			expect((await counters(page)).ratings_set).toBe(1)
			expect(await textOf(page, `${ROOT}/${FOLDER}/${PHOTOS[3]}.jpg.xmp`)).toMatch(/xmp:Rating(="|>)3/)
		})
	})
}
