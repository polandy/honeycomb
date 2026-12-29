// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { settled } from './a11y.ts'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, pickLabel, upload, withCaptureTime } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { IPAD_MINI } from './touch-targets.ts'
import { expectDialogFits } from './viewports.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const TRIP = 'Library/Trips/2009 Asia'
const SELECTION = 'Library/selektion-trip-a-2010'
const LONELY = `${SELECTION}/099-LONELY.jpg`
const MOVED = `${TRIP}/099-LONELY.jpg`
/** Two edited copies of the first original, by their names in the selection folder. */
const EDITED = ['030-IMG_3107.jpg', '031-IMG_3107.jpg'] as const
/** Narrow enough that the text on a taken name takes two lines. */
const NARROW = { width: 390, height: 844 }
const PHONE = { width: 427, height: 952 }
const SECOND = withCaptureTime(JPEG, '2010:01:01 10:00:00')

/** Two originals in two cities of the trip, an identical copy of each, and a selection-only photo with a sidecar. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[`${TRIP}/01-city-a/IMG_3107.jpg`, readFileSync(`${FIXTURES}/lightroom-original.jpg`)],
	[`${TRIP}/06-city-f/IMG_3190.jpg`, SECOND],
	[`${SELECTION}/016-IMG_3107.jpg`, readFileSync(`${FIXTURES}/lightroom-original.jpg`)],
	[`${SELECTION}/022-IMG_3190.jpg`, SECOND],
	[LONELY, withCaptureTime(JPEG, '2012:03:04 05:06:07')],
	[`${LONELY}.xmp`, pickLabel(3)],
]

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `selmove-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const folder of ['Library', 'Library/Trips', TRIP, `${TRIP}/01-city-a`, `${TRIP}/06-city-f`, SELECTION]) {
		await createFolder(page, folder, user.username)
	}
	for (const [path, content] of FILES) {
		await upload(page, path, content, user.username)
	}
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

async function screenshots(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.waitForFunction(() => [...document.images].every((image) => image.complete))
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-move-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

/** The original locations of what is in the user's trash bin. */
async function trashedLocations(page: Page): Promise<string[]> {
	const response = await page.request.fetch(`/remote.php/dav/trashbin/${user.username}/trash`, {
		method: 'PROPFIND',
		headers: await apiHeaders(page, { Depth: '1' }),
		data: '<d:propfind xmlns:d="DAV:" xmlns:nc="http://nextcloud.org/ns"><d:prop><nc:trashbin-original-location/></d:prop></d:propfind>',
	})
	return [...(await response.text()).matchAll(/<nc:trashbin-original-location>([^<]+)<\/nc:trashbin-original-location>/g)].map(([, location]) => location!).sort()
}

/** Scans, tags and trashes the verified copies, so the folder is resolved. */
async function resolved(page: Page, tagged = 3): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await page.locator('[data-step-tag]').click()
	await page.getByRole('dialog').getByRole('button', { name: /^Tag \d+ photos$/ }).click()
	await expect(page.locator('[data-tag-run]')).toContainText(`Tagged ${tagged} photos`)
	await expect(page.locator('[data-step-trash]')).toBeEnabled()
	await page.locator('[data-step-trash]').click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 2 copies to trash' }).click()
	await expect(page.locator('[data-result-card]')).toBeVisible()
}

async function moveStep(page: Page, testInfo: TestInfo, size: string): Promise<void> {
	await resolved(page)
	await expect(page.locator('[data-result-title]')).toHaveText('Resolved 1 folder')
	await expect(page.locator('[data-result-note]')).toContainText('1 photo exists only in selection folders')
	await expect(page.locator('[data-folder-state]')).toContainText('1 left in folder')
	expect(await exists(page, LONELY, user.username)).toBe(true)
	await screenshots(page, testInfo, `${size}-result`)

	await page.getByRole('button', { name: 'Move into trip folders…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Move 1 photo into their trip folders?' })
	await expect(dialog.locator('[data-move-line]')).toContainText('1 into Library/Trips/2009 Asia')
	await screenshots(page, testInfo, `${size}-confirm`)
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	expect(await exists(page, LONELY, user.username)).toBe(true)

	await page.getByRole('button', { name: 'Move into trip folders…' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 1 photo' }).click()
	await expect(page.getByText('Moved 1 photo into their trip folders').last()).toBeVisible()
	expect(await exists(page, MOVED, user.username)).toBe(true)
	expect(await exists(page, `${MOVED}.xmp`, user.username)).toBe(true)
	expect(await exists(page, LONELY, user.username)).toBe(false)
	expect(await exists(page, `${LONELY}.xmp`, user.username)).toBe(false)
	await screenshots(page, testInfo, `${size}-moved`)

	await page.getByRole('button', { name: 'Undo' }).click()
	await expect(page.getByText('Moved 1 photo back').last()).toBeVisible()
	expect(await exists(page, LONELY, user.username)).toBe(true)
	expect(await exists(page, `${LONELY}.xmp`, user.username)).toBe(true)
	expect(await exists(page, MOVED, user.username)).toBe(false)
}

// spec: SELFOLDERS-006.1, SELFOLDERS-006.2, SELFOLDERS-006.3, SELFOLDERS-006.4, SELFOLDERS-006.6
test('moves the selection-only photo with its sidecar into the trip folder and Undo puts it back, on a desktop', async ({ page }, testInfo) => {
	await moveStep(page, testInfo, 'desktop')
	expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true })

	// spec: SELFOLDERS-006.1, SELFOLDERS-006.4
	test('confirms the move in a bottom sheet and moves the photo', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE)
		await moveStep(page, testInfo, 'phone')
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
	})
})

// spec: SELFOLDERS-006.5
test('keeps a photo whose name is taken in the target and changes no file there', async ({ page }) => {
	await upload(page, MOVED, JPEG, user.username)
	await resolved(page)

	await page.getByRole('button', { name: 'Move into trip folders…' }).click()
	await expect(page.locator('[data-move-names]')).toHaveText('1 name is already taken in the trip folders. That photo stays where it is.')
	await page.getByRole('dialog').getByRole('button', { name: 'Move 1 photo' }).click()

	await page.locator('[data-move-run]').getByRole('button', { name: 'Details' }).click()
	await expect(page.locator('[data-left-photos]')).toContainText('name taken')
	expect(await exists(page, LONELY, user.username)).toBe(true)
	const kept = await page.request.get(`/remote.php/dav/files/${user.username}/${MOVED}`, { headers: await apiHeaders(page) })
	expect(Buffer.from(await kept.body()).equals(JPEG)).toBe(true)
})

/** Where the parts of the confirm lie that a changed count must not move. */
async function boxes(page: Page, dialog: Locator) {
	await settled(page)
	return Promise.all([dialog.getByRole('button', { name: 'Cancel' }), dialog.locator('[data-move-names]'), dialog.locator('[data-move-copy]').last()].map((part) => part.boundingBox()))
}

test.describe('on an iPad in portrait', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: IPAD_MINI.portrait })

	// spec: SELFOLDERS-006.12, SELFOLDERS-006.13, SELFOLDERS-006.15
	test('moves the ticked edited copy, keeps the unticked one and the original, and the confirm does not jump', async ({ page }, testInfo) => {
		const edited = readFileSync(`${FIXTURES}/edited-one-pixel.jpg`)
		for (const name of EDITED) {
			await upload(page, `${SELECTION}/${name}`, edited, user.username)
		}
		const taken = `${TRIP}/${EDITED[0]}`
		await upload(page, taken, JPEG, user.username)
		await resolved(page, 5)
		await expect(page.locator('[data-copies-note]')).toContainText('2 copies are edited')

		await page.getByRole('button', { name: 'Move into trip folders…' }).click()
		const dialog = page.getByRole('dialog')
		await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(3)
		await expect(dialog.locator('[data-move-names]')).toHaveText('1 name is already taken in the trip folders. That photo stays where it is.')
		await expect(dialog.getByRole('button', { name: 'Move 3 photos' })).toBeVisible()
		const before = await boxes(page, dialog)
		await dialog.locator('[data-move-copy]', { hasText: EDITED[0] }).click()
		await expect(dialog.getByRole('button', { name: 'Move 2 photos' })).toBeVisible()
		await expect(dialog.locator('[data-move-names]')).toHaveText('No name is taken in the trip folders.')
		expect(await boxes(page, dialog)).toEqual(before)
		await dialog.locator('[data-move-copy]', { hasText: EDITED[1] }).click()
		await expect(dialog.getByRole('button', { name: 'Move 1 photo', exact: true })).toBeVisible()
		expect(await boxes(page, dialog), 'the shorter label "Move 1 photo"').toEqual(before)
		await dialog.locator('[data-move-copy]', { hasText: EDITED[1] }).click()
		await page.setViewportSize(NARROW)
		const narrow = await boxes(page, dialog)
		await dialog.locator('[data-move-copy]', { hasText: EDITED[0] }).click()
		await expect(dialog.locator('[data-move-names]')).toHaveText('1 name is already taken in the trip folders. That photo stays where it is.')
		expect(await boxes(page, dialog), 'the two lines on a taken name').toEqual(narrow)
		await dialog.locator('[data-move-copy]', { hasText: EDITED[0] }).click()
		await page.setViewportSize(IPAD_MINI.portrait)
		await expect(dialog.getByRole('button', { name: 'Move 2 photos' })).toBeVisible()
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth)).toBeLessThanOrEqual(0)
		await screenshots(page, testInfo, 'ipad-copies')
		await expectDialogFits(page, dialog, 'selection-folders-move-copies')

		const answered = page.waitForResponse((response) => response.url().endsWith('/api/v1/move') && response.request().method() === 'POST')
		await dialog.getByRole('button', { name: 'Move 2 photos' }).click()
		expect((await answered).status()).toBe(200)
		await expect(page.getByText('Moved 2 photos into their trip folders').last()).toBeVisible()

		expect(await exists(page, `${SELECTION}/${EDITED[0]}`, user.username)).toBe(true)
		expect(await exists(page, `${SELECTION}/${EDITED[1]}`, user.username)).toBe(false)
		expect(await exists(page, `${TRIP}/${EDITED[1]}`, user.username)).toBe(true)
		for (const [path, content] of [FILES[0]!, [taken, JPEG]] as const) {
			const kept = await page.request.get(`/remote.php/dav/files/${user.username}/${path}`, { headers: await apiHeaders(page) })
			expect(Buffer.from(await kept.body()).equals(content), path).toBe(true)
		}
	})
})

// spec: SELFOLDERS-006.7, SELFOLDERS-006.8
test('removes the emptied folder to the trash bin after a confirm, on a desktop', async ({ page }, testInfo) => {
	await resolved(page)
	await page.getByRole('button', { name: 'Move into trip folders…' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 1 photo' }).click()
	await expect(page.getByText('Moved 1 photo into their trip folders').last()).toBeVisible()
	await expect(page.getByRole('button', { name: 'Remove empty folder…' })).toBeVisible()
	await screenshots(page, testInfo, 'desktop-empty')

	await page.getByRole('button', { name: 'Remove empty folder…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Move the empty folder Library/selektion-trip-a-2010 to trash?' })
	await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	expect(await exists(page, SELECTION, user.username)).toBe(true)

	await page.getByRole('button', { name: 'Remove empty folder…' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move folder to trash' }).click()
	await expect(page.getByText('Moved the folder to trash').last()).toBeVisible()
	expect(await exists(page, SELECTION, user.username)).toBe(false)
	expect(await trashedLocations(page)).toContain(SELECTION)
})

// spec: SELFOLDERS-006.7, SELFOLDERS-006.8
test('does not offer a folder with a hidden file and the endpoint refuses it', async ({ page }) => {
	await resolved(page)
	await page.getByRole('button', { name: 'Move into trip folders…' }).click()
	await page.getByRole('dialog').getByRole('button', { name: 'Move 1 photo' }).click()
	await expect(page.getByText('Moved 1 photo into their trip folders').last()).toBeVisible()
	await expect(page.getByRole('button', { name: 'Remove empty folder…' })).toBeVisible()
	await upload(page, `${SELECTION}/.nomedia`, Buffer.from(''), user.username)

	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await expect(page.locator('[data-folder-state]')).toContainText('Resolved')
	await expect(page.getByRole('button', { name: 'Remove empty folder…' })).toHaveCount(0)
	const latest = await (await page.request.get('/index.php/apps/honeycomb/api/v1/selection-folders/scans/latest', { headers: await apiHeaders(page) })).json() as { folders: { folderId: number }[] }
	const refused = await page.request.post(`/index.php/apps/honeycomb/api/v1/selection-folders/folders/${latest.folders[0]!.folderId}/trash`, { headers: await apiHeaders(page) })
	expect(refused.status()).toBe(409)
	expect((await refused.json() as { error: string }).error).toBe('notEmpty')
	expect(await exists(page, SELECTION, user.username)).toBe(true)
})

// spec: SELFOLDERS-006.9
test('offers neither the move nor Remove empty folder while the originals are protected', async ({ page }, testInfo) => {
	await resolved(page)
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	try {
		await page.goto('/index.php/apps/honeycomb/selection-folders')
		await expect(page.locator('[data-result-card]')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Move into trip folders…' })).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Remove empty folder…' })).toHaveCount(0)
		await screenshots(page, testInfo, 'protected')
		const latest = await (await page.request.get('/index.php/apps/honeycomb/api/v1/selection-folders/scans/latest', { headers: await apiHeaders(page) })).json() as { folders: { folderId: number }[] }
		const refused = await page.request.post(`/index.php/apps/honeycomb/api/v1/selection-folders/folders/${latest.folders[0]!.folderId}/trash`, { headers: await apiHeaders(page) })
		expect(refused.status()).toBe(403)
	} finally {
		occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	}
})
