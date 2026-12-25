// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, putSettings, resetViewState } from './cull.ts'
import { scanAndHash } from './duplicates.ts'
import { apiHeaders, createFolder, exists, JPEG, upload, withCaptureTime } from './files.ts'
import { deleteUser, logIn, occ } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'

const APP = '/index.php/apps/honeycomb/'
const DUPLICATES = '/index.php/apps/honeycomb/duplicates'
const API = '/index.php/apps/honeycomb/api/v1'
const TRASH = /\/apps\/honeycomb\/api\/v1\/duplicates\/trash$/
const TRIP = 'Photos/Trip'
const BACKUP = 'Photos/Backup'
const SHOT = withCaptureTime(JPEG, '2026:11:10 10:00:00')
const DEVICES = [
	{ name: 'desktop-1440x900', width: 1440, height: 900, touch: false },
	{ name: 'ipad-1194x834', width: 1194, height: 834, touch: true },
	{ name: 'phone-390x844', width: 390, height: 844, touch: true },
	{ name: 'phone-360x800', width: 360, height: 800, touch: true },
]
/** Where a run keeps screenshots for the PR, when asked. */
const SHOTS_DIR = process.env.HONEYCOMB_LOOKALIKE_SHOTS

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
/** The file id of each uploaded photo by its path. */
let ids: Record<string, number> = {}

test.beforeEach(async ({ page }) => {
	user = { username: `remove-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto(APP)
	await resetViewState(page)
	for (const folder of [TRIP, BACKUP]) {
		await createFolder(page, folder, user.username)
	}
	ids = {}
	for (const [path, content] of [[`${TRIP}/IMG_0001.jpg`, SHOT], [`${BACKUP}/IMG_0001.jpg`, SHOT], [`${BACKUP}/IMG_0003.jpg`, withCaptureTime(JPEG, '2026:11:12 10:00:00')]] as const) {
		ids[path] = await upload(page, path, content, user.username)
	}
	await putSettings(page, { libraryRoots: ['/Photos'], writeFlagsToXmp: true })
	const rule = await page.request.put(`${API}/duplicates/folders/rule`, { data: { a: TRIP, b: BACKUP, keep: TRIP }, headers: await apiHeaders(page) })
	expect(rule.status(), await rule.text()).toBe(200)
	await page.goto(DUPLICATES)
	await scanAndHash(page, 'Scan library')
})

test.afterEach(async ({ page }) => {
	occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	await deleteUser(user.username, page)
})

/** Culls `folder`, opens the loupe on IMG_0001 past its guide, shown on the first opening only, and the group by `S` once the chip found the copy. */
async function openGroup(page: Page, folder: string, firstOpening = true): Promise<{ loupe: Locator, group: Locator }> {
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const guide = loupe.getByRole('dialog', { name: 'How to cull' })
	if (firstOpening) {
		await guide.getByRole('button', { name: 'Got it' }).click()
	}
	await expect(guide).toBeHidden()
	await expect(loupe.locator('.loupe-title-row__lookalikes')).toHaveAccessibleName(/1 copy/)
	await page.keyboard.press('s')
	const group = page.getByRole('dialog', { name: 'Copies and similar · IMG_0001.jpg' })
	await expect(group.locator('[data-lookalike-copies]')).toBeVisible()
	return { loupe, group }
}

/** The sum of a statistics metric over the user's counters. */
async function counted(page: Page, metric: string): Promise<number> {
	const response = await page.request.get(`${API}/stats`, { headers: await apiHeaders(page) })
	const { counters } = await response.json() as { counters: { metric: string, value: number }[] }
	return counters.filter((row) => row.metric === metric).reduce((sum, row) => sum + row.value, 0)
}

/** Neither the page nor anything in it reaches past the viewport sideways. */
async function expectNoSidewaysScroll(page: Page) {
	const overflow = await page.evaluate(() => {
		const width = document.documentElement.clientWidth
		const past = [...document.querySelectorAll('body *')].filter((element) => element.getBoundingClientRect().right > width + 1 && getComputedStyle(element).visibility !== 'hidden')
		return { scroll: document.documentElement.scrollWidth - width, past: past.map((element) => element.className).slice(0, 5) }
	})
	expect(overflow).toEqual({ scroll: 0, past: [] })
}

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.touch, isMobile: device.touch })

		// spec: LOUPE-005.19, LOUPE-005.20, STATS-001.101
		test('asks with Cancel first, then moves the copy to the trash bin after merging it into the keeper\'s sidecar, counted once', async ({ page }, testInfo) => {
			const flagged = await page.request.put(`${API}/flags`, { data: { flags: [{ fileId: ids[`${BACKUP}/IMG_0001.jpg`], flag: 'picked', keepRaw: false }] }, headers: await apiHeaders(page) })
			expect(flagged.status(), await flagged.text()).toBe(200)
			const { group } = await openGroup(page, TRIP)
			const remove = group.locator('[data-lookalike-remove]')
			await expect(remove).toHaveText('Move 1 copy to trash…')
			// The press itself scrolls the button into view, so its place is measured from there.
			await remove.scrollIntoViewIfNeeded()
			const before = await remove.boundingBox()

			await remove.click()
			const confirm = page.getByRole('dialog', { name: 'Move 1 copy to the trash bin?' })
			await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
			await expect(confirm.locator('[data-confirm-from]')).toContainText(`From ${BACKUP}`)
			await expect(confirm.locator('[data-confirm-kept]')).toContainText(`Kept in ${TRIP}`)
			await expect(confirm.locator('[data-duplicate-merge]')).toContainText('picked')
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath(`lookalike-remove-confirm-${device.name}.png`), animations: 'disabled' })
			if (SHOTS_DIR !== undefined) {
				await page.screenshot({ path: `${SHOTS_DIR}/lookalike-remove-confirm-${device.name}.png`, animations: 'disabled' })
			}
			await confirm.getByRole('button', { name: 'Cancel' }).click()
			await expect(confirm).toBeHidden()
			expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(true)

			await remove.click()
			await confirm.getByRole('button', { name: 'Move 1 copy to trash' }).click()
			await expect(group.locator('[data-cleanup-report]')).toContainText('Moved 1 copy to the trash bin.')
			await expect(group.getByRole('button', { name: 'Restore all' })).toBeVisible()
			expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(false)
			expect(await exists(page, `${TRIP}/IMG_0001.jpg`, user.username)).toBe(true)
			const sidecar = await page.request.get(`/remote.php/dav/files/${user.username}/${TRIP}/IMG_0001.jpg.xmp`, { headers: await apiHeaders(page) })
			expect(sidecar.status()).toBe(200)
			expect(await sidecar.text()).toMatch(/PickLabel(="|>)/)
			await expect(remove).toBeDisabled()
			expect(await remove.boundingBox()).toEqual(before)
			expect(await counted(page, 'duplicates_removed_pictures')).toBe(1)
			if (device.touch) {
				await expectTouchTargets(group.locator('[data-lookalike-copies]'), device.name)
			}
			await expectNoSidewaysScroll(page)
			await group.locator('[data-duplicates-cleanup]').scrollIntoViewIfNeeded()
			await page.screenshot({ path: testInfo.outputPath(`lookalike-remove-done-${device.name}.png`), animations: 'disabled' })
			if (SHOTS_DIR !== undefined) {
				await page.screenshot({ path: `${SHOTS_DIR}/lookalike-remove-done-${device.name}.png`, animations: 'disabled' })
			}
		})
	})
}

// spec: LOUPE-005.21
test('lists a file the server left where it was, with its reason, and offers Try again', async ({ page }) => {
	await page.route(TRASH, async (route) => {
		const body = route.request().postDataJSON() as { groups: { copies: { fileId: number }[][] }[] }
		await route.fulfill({ json: { groups: body.groups.map((each) => each.copies.map((files) => files.map(({ fileId }) => ({ fileId, result: 'notPermitted' })))), run: null } })
	})
	const { group } = await openGroup(page, TRIP)

	await group.locator('[data-lookalike-remove]').click()
	await page.getByRole('dialog', { name: 'Move 1 copy to the trash bin?' }).getByRole('button', { name: 'Move 1 copy to trash' }).click()

	await expect(group.locator('[data-cleanup-report]')).toContainText('1 group skipped')
	await expect(group.locator('[data-cleanup-file]')).toHaveText(['IMG_0001.jpg: You may not delete this file'])
	await expect(group.getByRole('button', { name: 'Try again' })).toBeVisible()
	expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(true)
})

// spec: LOUPE-005.22
test('refuses a copy whose folder became a selection folder with 400 locked, and shows the admin\'s note while originals are protected', async ({ page }) => {
	const { group } = await openGroup(page, TRIP)
	const kind = await page.request.put(`${API}/duplicates/folder-kinds`, { data: { path: BACKUP, kind: 'selection' }, headers: await apiHeaders(page) })
	expect(kind.status(), await kind.text()).toBe(200)
	const refused = page.waitForResponse(TRASH)

	await group.locator('[data-lookalike-remove]').click()
	await page.getByRole('dialog', { name: 'Move 1 copy to the trash bin?' }).getByRole('button', { name: 'Move 1 copy to trash' }).click()

	expect((await refused).status()).toBe(400)
	await expect(group.locator('[data-duplicates-cleanup]')).toContainText('A copy lies in a selection folder now, so nothing was moved.')
	expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(true)

	const reset = await page.request.put(`${API}/duplicates/folder-kinds`, { data: { path: BACKUP, kind: null }, headers: await apiHeaders(page) })
	expect(reset.status(), await reset.text()).toBe(200)
	occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	const again = await openGroup(page, TRIP, false)
	await expect(again.group.locator('[data-lookalike-removing-off]')).toHaveText('Removing is switched off by your admin')
	await expect(again.group.locator('[data-lookalike-remove]')).toHaveCount(0)
})

// spec: LOUPE-005.24, LOUPE-005.23
test('moves the shown photo\'s own copy, the loupe moves on after Back, and Recent cleanups restores it after a reload', async ({ page }) => {
	const { loupe, group } = await openGroup(page, BACKUP)
	await expect(group.locator('[data-duplicate-copy]').filter({ hasText: 'This photo' })).toContainText('Remove')

	await group.locator('[data-lookalike-remove]').click()
	await page.getByRole('dialog', { name: 'Move 1 copy to the trash bin?' }).getByRole('button', { name: 'Move 1 copy to trash' }).click()
	await expect(group.locator('[data-cleanup-report]')).toContainText('Moved 1 copy to the trash bin.')
	await group.getByRole('button', { name: 'Back to the photo' }).click()

	await expect(group).toBeHidden()
	await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeAttached()
	await expect(loupe.getByText('1 of 1')).toBeVisible()

	await page.goto(DUPLICATES)
	const row = page.locator('[data-recent-run]')
	await expect(row).toContainText(`1 copy from ${BACKUP}`)
	await row.getByRole('button', { name: 'Restore' }).click()
	await expect(page.locator('[data-recent-result]')).toHaveText('Restored 1 copy from the trash bin.')
	expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(true)
})

// spec: LOUPE-005.25
test('hands a locked copy to Selection folders, its folder ticked, and counts it in no removal', async ({ page }) => {
	const kind = await page.request.put(`${API}/duplicates/folder-kinds`, { data: { path: BACKUP, kind: 'selection' }, headers: await apiHeaders(page) })
	expect(kind.status(), await kind.text()).toBe(200)
	const { loupe, group } = await openGroup(page, TRIP)
	const locked = group.locator('[data-duplicate-copy]').filter({ hasText: 'Locked: selection folder' })
	await expect(group.locator('[data-lookalike-remove]')).toHaveText('Move 0 copies to trash…')
	await expect(group.locator('[data-lookalike-remove]')).toBeDisabled()

	await locked.getByRole('button', { name: 'Open in Selection folders' }).click()

	await expect(loupe).toBeHidden()
	await page.locator('.selection-folders-page[data-settled]').waitFor()
	await expect(page.getByRole('button', { name: /^Scan 1 folder/ })).toBeVisible()
})
