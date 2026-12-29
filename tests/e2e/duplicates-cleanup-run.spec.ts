// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { scanAndHash } from './duplicates.ts'
import { apiHeaders, createFolder, exists, JPEG, upload, withCaptureTime } from './files.ts'
import { addUser, deleteUser, logIn, occ, requestsAnswered, withoutSampleFiles } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'

const APP = '/index.php/apps/honeycomb/'
const PAGE = '/index.php/apps/honeycomb/duplicates'
const RULE = '/index.php/apps/honeycomb/api/v1/duplicates/folders/rule'
const TRASH = /\/apps\/honeycomb\/api\/v1\/duplicates\/trash$/
const SIDECARS = /\/apps\/honeycomb\/api\/v1\/sidecars$/
const VIEWPORTS = { 'desktop-1280x800': { width: 1280, height: 800 }, 'tablet-768x1024': { width: 768, height: 1024 }, 'phone-390x844': { width: 390, height: 844 } }
const TRIP = 'Photos/2020/2020-08 Gardasee'
const BACKUP = 'Photos/Backup'
const SHOTS = [['IMG_0001.jpg', '2026:11:10 10:00:00'], ['IMG_0002.jpg', '2026:11:11 10:00:00']] as const
/** The widths a page must fit without scrolling sideways. */
const WIDTHS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]

/** A sidecar as digiKam writes it, with the rating and the red label. */
function rated(rating: number, label = 'Red') {
	return Buffer.from(`<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="${rating}" xmp:Label="${label}"/></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`)
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `cleanup-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	await addUser(user)
	await logIn(page, user, APP)
	await resetViewState(page)
	for (const folder of ['Photos', 'Photos/2020', TRIP, BACKUP]) {
		await createFolder(page, folder, user.username)
	}
	for (const [name, time] of SHOTS) {
		for (const folder of [TRIP, BACKUP]) {
			await upload(page, `${folder}/${name}`, withCaptureTime(JPEG, time), user.username)
		}
	}
	await putSettings(page, { libraryRoots: ['/Photos'] })
	const rule = await page.request.put(RULE, { data: { a: TRIP, b: BACKUP, keep: TRIP }, headers: await apiHeaders(page) })
	expect(rule.status(), await rule.text()).toBe(200)
	await page.goto(PAGE)
	await scanAndHash(page, 'Scan library')
})

test.afterEach(async ({ page }) => {
	await requestsAnswered(page)
	await occ(['config:app:delete', 'honeycomb', 'protect_originals'])
	await deleteUser(user.username, page)
})

/** Opens the pair and its review dialog. */
async function review(page: Page): Promise<void> {
	await page.goto(PAGE)
	await page.locator('[data-folder-pair]').click()
	const bar = page.locator('[data-pair-review]')
	await expect(bar).toContainText('2 groups follow the rule')
	await bar.getByRole('button', { name: 'Review and move…' }).click()
}

/** Holds the first trash request until the returned release is called; with `stale`, the second group sent carries a keeper etag the server no longer has. */
async function holdFirstTrash(page: Page, stale = false): Promise<() => void> {
	let release = (): void => {}
	const held = new Promise<void>((resolve) => {
		release = resolve
	})
	let first = true
	let sent = 0
	await page.route(TRASH, async (route: Route) => {
		if (first) {
			first = false
			await held
		}
		const body = route.request().postDataJSON() as { groups: { keeper: { etag: string }[] }[] }
		for (const group of body.groups) {
			sent += 1
			if (stale && sent === 2) {
				group.keeper[0]!.etag = 'changed-since-the-scan'
			}
		}
		await route.continue({ postData: JSON.stringify(body) })
	})
	return release
}

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
	test.describe(device, () => {
		test.use({ viewport, hasTouch: true })

		// spec: DUPLICATES-007.15, DUPLICATES-006.16, DUPLICATES-007.16
		test('reviews a pair by folder with Cancel in focus, runs the job with Stop and reports the group that changed', async ({ page }, testInfo) => {
			await review(page)
			const dialog = page.getByRole('dialog')
			await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
			await expect(dialog.locator('[data-confirm-from]')).toContainText(`From ${BACKUP}`)
			await expect(dialog.locator('[data-confirm-from]')).toContainText('2 copies, 2 files')
			await expect(dialog.locator('[data-confirm-kept]')).toContainText(`Kept in ${TRIP}`)
			// Every count stays on screen next to its label, also at 390 px.
			const values = dialog.locator('[data-duplicate-confirm] > table').first().locator('td:nth-child(2)')
			await expect(values).toHaveText(['2', '2', '2', /kB$/])
			for (const value of await values.all()) {
				await expect(value).toBeInViewport({ ratio: 1 })
			}
			await page.screenshot({ path: testInfo.outputPath(`duplicates-review-${device}.png`), animations: 'disabled' })
			await dialog.getByRole('button', { name: 'Cancel' }).click()
			expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(true)

			// The second group's keeper reads as changed since the list was read, so the server skips it.
			const release = await holdFirstTrash(page, true)
			await page.locator('[data-pair-review]').getByRole('button', { name: 'Review and move…' }).click()
			await dialog.getByRole('button', { name: 'Move 2 copies to trash' }).click()
			const progress = page.locator('[data-duplicates-cleanup]')
			await expect(progress.getByRole('progressbar')).toBeVisible()
			await expect(progress.getByRole('button', { name: /Stop/ })).toBeVisible()
			await expectTouchTargets(progress, device)
			await page.screenshot({ path: testInfo.outputPath(`duplicates-cleanup-running-${device}.png`), animations: 'disabled' })
			release()

			const report = page.locator('[data-cleanup-report]')
			await expect(report).toContainText('Cleaned 1 group, 1 copy')
			await expect(report).toContainText('1 group skipped: changed since the scan')
			await expect(page.locator('[data-cleanup-skipped]')).toContainText('changed since the scan')
			await expect(page.getByRole('button', { name: 'Restore all' })).toBeVisible()
			const kept = await Promise.all(SHOTS.map(([name]) => exists(page, `${BACKUP}/${name}`, user.username)))
			expect(kept.filter(Boolean)).toHaveLength(1)
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
			await page.screenshot({ path: testInfo.outputPath(`duplicates-cleanup-partial-${device}.png`), animations: 'disabled' })
		})
	})
}

// spec: DUPLICATES-006.18, DUPLICATES-006.17
test('restores a cleanup from Recent cleanups after a reload', async ({ page }, testInfo) => {
	await review(page)
	await page.getByRole('dialog').getByRole('button', { name: 'Move 2 copies to trash' }).click()
	await expect(page.locator('[data-cleanup-report]')).toContainText('Cleaned 2 groups, 2 copies')
	expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(false)

	// A fresh page load: the Duplicates page keeps no address of its own, so it is opened again.
	await page.goto(PAGE)
	const row = page.locator('[data-recent-run]')
	await expect(row).toHaveCount(1)
	await expect(row).toContainText(`2 copies from ${BACKUP}`)
	await page.locator('[data-recent-cleanups]').scrollIntoViewIfNeeded()
	await page.screenshot({ path: testInfo.outputPath('duplicates-recent-cleanups.png'), animations: 'disabled' })
	await row.getByRole('button', { name: 'Restore' }).click()

	await expect(page.locator('[data-recent-result]')).toHaveText('Restored 2 copies from the trash bin.')
	await expect(row.locator('[data-recent-end]')).toHaveText('Restored')
	for (const [name] of SHOTS) {
		expect(await exists(page, `${BACKUP}/${name}`, user.username)).toBe(true)
	}
})

// spec: DUPLICATES-006.20, DUPLICATES-006.21
test('offers the emptied source folder and moves it to the trash bin only on confirm', async ({ page }, testInfo) => {
	await review(page)
	await page.getByRole('dialog').getByRole('button', { name: 'Move 2 copies to trash' }).click()

	const remove = page.getByRole('button', { name: 'Remove empty folder Backup…' })
	await expect(remove).toBeVisible()
	await remove.click()
	const dialog = page.getByRole('dialog')
	await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
	await page.screenshot({ path: testInfo.outputPath('duplicates-remove-empty-folder.png'), animations: 'disabled' })
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	expect(await exists(page, BACKUP, user.username)).toBe(true)

	await remove.click()
	await dialog.getByRole('button', { name: 'Move folder to trash' }).click()
	await expect(page.locator('[data-cleanup-folder-outcome]')).toHaveText('Moved the folder Backup to the trash bin.')
	expect(await exists(page, BACKUP, user.username)).toBe(false)
	expect(await exists(page, TRIP, user.username)).toBe(true)
})

// spec: DUPLICATES-006.23
test('merges what the sidecars of never opened folders hold, and lowers no rating of the kept copy', async ({ page }, testInfo) => {
	await upload(page, `${TRIP}/IMG_0001.jpg.xmp`, rated(5), user.username)
	await upload(page, `${BACKUP}/IMG_0001.jpg.xmp`, rated(3, 'Blue'), user.username)
	await upload(page, `${BACKUP}/IMG_0002.jpg.xmp`, rated(4), user.username)
	await review(page)
	const dialog = page.getByRole('dialog')
	await expect(dialog.locator('[data-duplicate-merge]')).toContainText('in 1 of 2 groups')
	for (const size of WIDTHS) {
		await page.setViewportSize(size)
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
		expect(await dialog.locator('[data-duplicate-confirm]').evaluate((body) => [body, ...body.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().right > window.innerWidth).length)).toBe(0)
		await page.screenshot({ path: testInfo.outputPath(`duplicates-merge-${size.width}.png`), animations: 'disabled' })
	}
	await dialog.getByRole('button', { name: 'Move 2 copies to trash' }).click()
	await expect(page.locator('[data-cleanup-report]')).toContainText('Cleaned 2 groups, 2 copies')

	const sidecar = async (name: string) => (await page.request.get(`/remote.php/dav/files/${user.username}/${TRIP}/${name}.xmp`)).text()
	expect(await sidecar('IMG_0001.jpg')).toBe(rated(5).toString())
	expect(await sidecar('IMG_0002.jpg')).toMatch(/xmp:Rating(="|>)4/)
})

// spec: DUPLICATES-006.24
test('keeps the copies of a group whose sidecar cannot be read, and says so before the move', async ({ page }, testInfo) => {
	await upload(page, `${BACKUP}/IMG_0001.jpg.xmp`, Buffer.from('no xmp'), user.username)
	await review(page)
	const dialog = page.getByRole('dialog')
	await expect(dialog.locator('[data-duplicate-unread]')).toContainText('of 1 group could not be read')
	await expect(dialog.locator('[data-duplicate-merge]')).toHaveCount(0)
	await page.screenshot({ path: testInfo.outputPath('duplicates-unread.png'), animations: 'disabled' })
	await dialog.getByRole('button', { name: 'Move 2 copies to trash' }).click()

	await expect(page.locator('[data-cleanup-report]')).toContainText('1 group skipped: its metadata could not be merged')
	expect(await exists(page, `${BACKUP}/IMG_0001.jpg`, user.username)).toBe(true)
	expect(await exists(page, `${BACKUP}/IMG_0002.jpg`, user.username)).toBe(false)
})

// spec: DUPLICATES-007.16
test('skips a group whose merge fails and trashes nothing of it', async ({ page }) => {
	// The first photo's removed copy has a sidecar with a rating, so its merge writes a sidecar, which fails.
	await upload(page, `${BACKUP}/IMG_0001.jpg.xmp`, rated(4), user.username)
	await page.route(SIDECARS, (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { error: 'internal' } }) : route.continue()))
	await review(page)
	await page.getByRole('dialog').getByRole('button', { name: 'Move 2 copies to trash' }).click()

	const report = page.locator('[data-cleanup-report]')
	await expect(report).toContainText('Cleaned 1 group, 1 copy')
	await expect(report).toContainText('1 group skipped: its metadata could not be merged')
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

// spec: DUPLICATES-007.16
test('ends at once when the admin protects the originals during the run', async ({ page }) => {
	const release = await holdFirstTrash(page)
	await review(page)
	await page.getByRole('dialog').getByRole('button', { name: 'Move 2 copies to trash' }).click()
	await expect(page.locator('[data-duplicates-cleanup]').getByRole('progressbar')).toBeVisible()

	await occ(['config:app:set', 'honeycomb', 'protect_originals', '--value=yes'])
	release()

	await expect(page.locator('[data-duplicates-cleanup]')).toContainText('Removing is switched off by your admin')
	for (const [name] of SHOTS) {
		expect(await exists(page, `${BACKUP}/${name}`, user.username)).toBe(true)
	}
})
