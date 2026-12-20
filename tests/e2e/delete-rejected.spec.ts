// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, exists, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const ROOT = '/Library'
/** 5 rejects in one folder and 4 in another: with one rescued, 8 go to the trash bin in the server run (ADR 0108). */
const REJECTS: Record<string, number> = { Alps: 5, Beach: 4 }
/** Pixel 9 Pro portrait, a reference device (docs/dev/plan.md). */
const PHONE = { width: 427, height: 952 }
/** The phone of the 0.8.0 release acceptance, where the whole-library listing timed out. */
const SMALL_PHONE = { width: 390, height: 844 }
/** The setup of two folders with their photos and the run take longer than the default test budget. */
const SETUP_TIMEOUT_MS = 90_000
/** The client's timeout of the rejects listing (`LISTING_TIMEOUT_MS`). */
const LISTING_TIMEOUT_MS = 30_000

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}
const fileIds = new Map<string, number>()

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `rejects-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, 'Library', user.username)
	fileIds.clear()
	for (const [folder, count] of Object.entries(REJECTS)) {
		await createFolder(page, `Library/${folder}`, user.username)
		for (let index = 1; index <= count + 1; index++) {
			fileIds.set(`${folder}/IMG_000${index}.jpg`, await upload(page, `Library/${folder}/IMG_000${index}.jpg`, JPEG, user.username))
		}
	}
	// The last photo of each folder is picked, so the card counts only the rejects.
	const flags = [...fileIds].map(([name, fileId]) => ({ fileId, flag: /IMG_000(\d)/.exec(name)![1] === String(REJECTS[name.split('/')[0]!]! + 1) ? 'picked' : 'rejected', keepRaw: false }))
	const saved = await page.request.put(`${API}/flags`, { data: { flags }, headers: await apiHeaders(page) })
	expect(saved.status()).toBe(200)
})

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Opens the *Library* screen on the root, once both folders are listed. */
async function openLibrary(page: Page) {
	await putSettings(page, { libraryRoots: [ROOT] })
	await page.goto('/index.php/apps/honeycomb/')
	const list = page.locator('.folders-screen')
	await expect(list.getByRole('article', { name: 'Beach' })).toBeVisible()
	return list
}

/** Holds the page's first step of the server run until `release`; it then reaches the server, as do the later steps. */
async function holdFirstStep(page: Page) {
	let release = (): void => {}
	const released = new Promise<void>((resolve) => (release = resolve))
	let held = (): void => {}
	const firstHeld = new Promise<void>((resolve) => (held = resolve))
	let steps = 0
	await page.route('**/apps/honeycomb/api/v1/library/rejects/run/step', async (route) => {
		if (++steps === 1) {
			held()
			await released
		}
		await route.continue()
	})
	return { firstHeld, release }
}

/** Starts the delete of the library's rejects with IMG_0001 of Alps rescued: 8 photos. */
async function startDelete(page: Page, list: ReturnType<Page['locator']>) {
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()
	const rescued = page.waitForResponse((response) => response.url().endsWith('/api/v1/flags') && response.request().method() === 'PUT' && response.ok())
	await dialog.getByRole('button', { name: 'IMG_0001.jpg', exact: true }).first().click()
	await rescued
	await dialog.getByRole('button', { name: 'Continue: delete 8' }).click()
	await dialog.getByRole('button', { name: 'Move 8 files to trash' }).click()
	await expect(dialog).toBeHidden()
}

/** Leaves for the library's grid while the run waits, where its photos are queued, and comes back. */
async function visitGrid(page: Page, list: ReturnType<Page['locator']>, shot: string) {
	await page.getByRole('button', { name: 'Cull this folder' }).click()
	await page.locator('.flag-filter').getByRole('button', { name: 'Rejected' }).click()
	await expect(page.getByLabel(/queued for trash/).first()).toBeVisible()
	await expect(page.getByRole('button', { name: /^Checking the photos…|^Moving to trash/ })).toBeVisible()
	await page.screenshot({ path: shot, animations: 'disabled' })
	await page.getByRole('button', { name: 'Back to folders' }).click()
	await expect(list.getByRole('article', { name: 'Beach' })).toBeVisible()
}

/** Waits for the green end of all 8 photos, then restores them and checks they are back. */
async function finishAndRestore(page: Page, shot: (name: string) => string) {
	const strip = page.getByRole('button', { name: /^Moved 8 photos to trash\./ })
	await expect(strip).toBeVisible()
	await page.screenshot({ path: shot('job-strip-done'), animations: 'disabled' })
	await strip.click()
	const done = page.getByRole('dialog', { name: 'Moved to trash' })
	await expect(done.getByRole('button', { name: 'Restore 8' })).toBeVisible()
	expect(await exists(page, 'Library/Alps/IMG_0002.jpg', user.username)).toBe(false)
	expect(await exists(page, 'Library/Alps/IMG_0001.jpg', user.username)).toBe(true)
	await page.screenshot({ path: shot('job-panel-done'), animations: 'disabled' })
	await done.getByRole('button', { name: 'Restore 8' }).click()
	const restored = page.getByRole('dialog', { name: 'Restored' })
	await expect(restored.getByRole('button', { name: 'Close' })).toBeVisible()
	expect(await exists(page, 'Library/Alps/IMG_0002.jpg', user.username)).toBe(true)
	await restored.getByRole('button', { name: 'Close' }).click()
	await expect(restored).toBeHidden()
	await expect(page.locator('.folders-screen').getByText(/^8 rejected photos · about .+ in 2 folders$/)).toBeVisible()
}

// spec: DELETE-005.1, DELETE-005.7, DELETE-005.8, DELETE-005.9, DELETE-005.11, DELETE-005.23, DELETE-005.26, DELETE-005.19
test('deletes the rejects on the server past a visit to a folder and restores all', async ({ page }, testInfo) => {
	const list = await openLibrary(page)
	await expect(list.getByText(/^9 rejected photos · about .+ in 2 folders$/)).toBeVisible()
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await expect(dialog.getByRole('radio', { name: /Library and subfolders/ })).toBeChecked()
	await expect(dialog.getByRole('switch', { name: 'Include folders shared by you' })).not.toBeChecked()
	await expect(dialog.getByText('Rejects saved only in XMP sidecars are not included.')).toBeVisible()
	await dialog.getByRole('button', { name: 'Cancel' }).click()

	const run = await holdFirstStep(page)
	await startDelete(page, list)
	await run.firstHeld
	await visitGrid(page, list, testInfo.outputPath('job-strip-desktop.png'))
	run.release()

	await finishAndRestore(page, (name) => testInfo.outputPath(`${name}-desktop.png`))
})

// spec: DELETE-005.43
test('the progress card never shows Counting… nor changes its height while the run goes on', async ({ page }, testInfo) => {
	const list = await openLibrary(page)
	const card = list.getByLabel('Library progress')
	await expect(card).toContainText(' of ')
	// Records the card's text and height at every change of the page until the run ended.
	const recorded = await page.evaluateHandle(() => {
		const card = document.querySelector('.folders-progress')!
		const seen = { texts: new Set<string>(), heights: new Set<number>() }
		const note = () => {
			seen.texts.add(card.textContent ?? '')
			seen.heights.add(Math.round(card.getBoundingClientRect().height))
		}
		note()
		new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
		return seen
	})
	const before = await card.boundingBox()
	await startDelete(page, list)
	await expect(page.getByRole('button', { name: /^Moved 8 photos to trash|^Moved to trash/ })).toBeVisible()
	await expect(list.getByText('No rejected photos here.')).toBeVisible()
	await card.screenshot({ path: testInfo.outputPath('card-after-delete.png'), animations: 'disabled' })
	const seen = await recorded.evaluate(({ texts, heights }) => ({ texts: [...texts], heights: [...heights] }))
	expect(seen.texts.filter((text) => text.includes('Counting…'))).toEqual([])
	expect(seen.heights).toEqual([Math.round(before!.height)])
})

// spec: DELETE-005.44, DELETE-005.46, DELETE-005.13
test('a reload mid-run neither asks nor stops it: the app takes the run up and it ends with the photo changed meanwhile left in place', async ({ page }, testInfo) => {
	const list = await openLibrary(page)
	let held = (): void => {}
	const firstHeld = new Promise<void>((resolve) => (held = resolve))
	// The first step never answers: the reload cuts it off before it reaches the server.
	await page.route('**/apps/honeycomb/api/v1/library/rejects/run/step', () => held())
	await startDelete(page, list)
	await firstHeld
	await upload(page, 'Library/Beach/IMG_0001.jpg', Buffer.concat([JPEG, Buffer.from([0])]), user.username)

	const asked: string[] = []
	page.on('dialog', async (dialog) => {
		asked.push(dialog.type())
		await dialog.accept()
	})
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await page.reload()

	const strip = page.getByRole('button', { name: /^Moved 7 photos to trash\./ })
	await expect(strip).toBeVisible()
	expect(asked).toEqual([])
	await page.screenshot({ path: testInfo.outputPath('job-strip-taken-up-desktop.png'), animations: 'disabled' })
	await strip.click()
	const done = page.getByRole('dialog', { name: 'Moved to trash' })
	await expect(done.getByText('1 photo stayed in place: it changed or was rescued since the listing.')).toBeVisible()
	await expect(done.getByRole('button', { name: 'Restore 7' })).toBeVisible()
	await page.screenshot({ path: testInfo.outputPath('job-panel-taken-up-desktop.png'), animations: 'disabled' })
	expect(await exists(page, 'Library/Beach/IMG_0001.jpg', user.username)).toBe(true)
	expect(await exists(page, 'Library/Beach/IMG_0002.jpg', user.username)).toBe(false)
	expect(await exists(page, 'Library/Alps/IMG_0002.jpg', user.username)).toBe(false)
	await done.getByRole('button', { name: 'Close' }).click()
	await expect(done).toBeHidden()
	await page.reload()
	await expect(list.getByRole('article', { name: 'Beach' })).toBeVisible()
	await expect(page.locator('.job-strip')).toHaveCount(0)
})

// spec: DELETE-005.20
test('the reject review on a phone loads the thumbnail of every tile in both folders', async ({ page }, testInfo) => {
	await page.setViewportSize(PHONE)
	const list = await openLibrary(page)
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()

	const images = dialog.locator('.rejects-review img')
	await expect(images).toHaveCount(9)
	for (const image of await images.all()) {
		// The tiles load lazily, so each is scrolled into view before it is checked.
		await image.scrollIntoViewIfNeeded()
		// decode() settles once the image has loaded and rejects for a broken one.
		expect(await image.evaluate(async (element: HTMLImageElement) => {
			await element.decode()
			return element.naturalWidth
		})).toBeGreaterThan(0)
	}
	await page.screenshot({ path: testInfo.outputPath('rejects-review-phone.png'), animations: 'disabled' })
	await dialog.getByRole('button', { name: 'Cancel' }).click()
	await expect(dialog).toBeHidden()
})

// spec: DELETE-005.2, DELETE-005.24
test('on a phone the run is a bar and its panel a bottom sheet, through the end and a restore', async ({ page }, testInfo) => {
	await page.setViewportSize(PHONE)
	const list = await openLibrary(page)
	const run = await holdFirstStep(page)
	await startDelete(page, list)
	await run.firstHeld
	await visitGrid(page, list, testInfo.outputPath('job-strip-phone.png'))
	await page.getByRole('button', { name: /^Checking the photos…|^Moving to trash/ }).click()
	const sheet = page.getByRole('dialog', { name: /^Moving to trash|^Checking/ })
	await expect(sheet).toHaveAttribute('aria-modal', 'true')
	await page.screenshot({ path: testInfo.outputPath('job-panel-phone.png'), animations: 'disabled' })
	await sheet.getByRole('button', { name: 'Collapse' }).click()
	run.release()

	await finishAndRestore(page, (name) => testInfo.outputPath(`${name}-phone.png`))
})

// spec: DELETE-005.54
test('the finished strip stays clear of the selection action bar on phones and a tablet', async ({ page }, testInfo) => {
	test.setTimeout(SETUP_TIMEOUT_MS)
	await page.setViewportSize(SMALL_PHONE)
	const list = await openLibrary(page)
	const run = await holdFirstStep(page)
	await startDelete(page, list)
	await run.firstHeld
	await page.getByRole('button', { name: 'Cull this folder' }).click()
	run.release()
	const strip = page.locator('.job-strip').filter({ hasText: /^Moved 8 photos/ })
	await expect(strip).toBeVisible()
	await page.getByRole('button', { name: 'Select', exact: true }).click()
	const bar = page.locator('.selection-bar')
	await expect(bar).toBeVisible()
	for (const viewport of [SMALL_PHONE, { width: 412, height: 915 }, { width: 820, height: 1180 }]) {
		await page.setViewportSize(viewport)
		await page.screenshot({ path: testInfo.outputPath(`job-strip-above-bar-${viewport.width}.png`), animations: 'disabled' })
		const [stripBox, barBox] = [(await strip.boundingBox())!, (await bar.boundingBox())!]
		expect(stripBox.y + stripBox.height, `${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(barBox.y)
		const buttons = bar.getByRole('button')
		for (let index = 0; index < await buttons.count(); index++) {
			const button = buttons.nth(index)
			if (!await button.isVisible()) {
				continue
			}
			const box = (await button.boundingBox())!
			const covered = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.job-strip') !== null, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
			expect(covered, `${await button.innerText()} at ${viewport.width}x${viewport.height}`).toBe(false)
		}
	}
	// The thumbnails of the trashed photos never answer; a new document drops them for the drain.
	await page.goto('/index.php/apps/honeycomb/')
})

/** What moves inside the strip or the panel, leaving out the buttons' own colour fades. */
async function motion(page: Page) {
	return page.evaluate(() => {
		const parts = [...document.querySelectorAll('.job-strip, .job-strip *, .job-panel, .job-panel *')].filter((part) => part.closest('.button-vue') === null)
		const transitions = parts.filter((part) => getComputedStyle(part).transitionDuration.split(',').some((duration) => parseFloat(duration) > 0))
		const animations = document.getAnimations().filter((animation) => parts.includes((animation.effect as KeyframeEffect | null)?.target as Element))
		return [...transitions.map((part) => `transition on ${part.getAttribute('class') ?? ''}`), ...animations.map((animation) => `animation ${animation.id}`)]
	})
}

// spec: DELETE-005.42
test('under reduced motion the strip and its panel neither spin nor slide', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	const list = await openLibrary(page)
	const run = await holdFirstStep(page)
	await startDelete(page, list)
	await run.firstHeld
	try {
		const strip = page.getByRole('button', { name: /^Checking the photos…|^Moving to trash/ })
		await expect(strip).toBeVisible()
		expect(await motion(page)).toEqual([])
		await strip.click()
		await expect(page.getByRole('dialog', { name: /^Moving to trash|^Checking/ })).toBeVisible()
		expect(await motion(page)).toEqual([])
	} finally {
		run.release()
	}
	await expect(page.getByRole('button', { name: /^Moved 8 photos to trash\./ }).or(page.getByRole('dialog', { name: 'Moved to trash' }))).toBeVisible()
})

// spec: DELETE-005.21
test('lists the rejects of several folders, skipping those without, and reaches the review on a small phone', async ({ page }, testInfo) => {
	await createFolder(page, 'Library/City', user.username)
	await createFolder(page, 'Library/City/Night', user.username)
	const night = await upload(page, 'Library/City/Night/IMG_0001.jpg', JPEG, user.username)
	const picks: number[] = []
	for (const folder of ['Forest', 'Lake', 'River']) {
		await createFolder(page, `Library/${folder}`, user.username)
		picks.push(await upload(page, `Library/${folder}/IMG_0001.jpg`, JPEG, user.username))
	}
	const flags = [{ fileId: night, flag: 'rejected', keepRaw: false }, ...picks.map((fileId) => ({ fileId, flag: 'picked', keepRaw: false }))]
	expect((await page.request.put(`${API}/flags`, { data: { flags }, headers: await apiHeaders(page) })).status()).toBe(200)
	await page.setViewportSize(SMALL_PHONE)
	const list = await openLibrary(page)
	await expect(list.getByText(/^10 rejected photos · about .+ in 3 folders$/)).toBeVisible()

	const listed = page.waitForResponse((response) => response.url().includes('/api/v1/library/rejects') && response.ok())
	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const body = await (await listed).json() as { folders: { path: string }[], truncated: boolean }
	expect(body.folders.map((folder) => folder.path)).toEqual(['/Library/Alps', '/Library/Beach', '/Library/City/Night'])
	expect(body.truncated).toBe(false)
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await dialog.getByRole('button', { name: 'Continue' }).click()

	await expect(dialog.getByRole('button', { name: 'Continue: delete 10' })).toBeVisible()
	await expect(dialog.getByRole('button', { name: 'IMG_0001.jpg', exact: true })).toHaveCount(3)
	await page.screenshot({ path: testInfo.outputPath('rejects-review-small-phone.png'), animations: 'disabled' })
})

// spec: DELETE-005.22
test('a listing that runs out of time says so on a small phone, and Try again lists again', async ({ page }, testInfo) => {
	await page.setViewportSize(SMALL_PHONE)
	await page.clock.install()
	const list = await openLibrary(page)
	let held = (): void => {}
	const listingHeld = new Promise<void>((resolve) => (held = resolve))
	await page.route((url) => url.pathname.endsWith('/api/v1/library/rejects'), () => held())

	await list.getByRole('button', { name: 'Delete rejected…' }).click()
	const dialog = page.getByRole('dialog', { name: 'Delete rejected photos' })
	await expect(dialog.getByText('Listing the rejected photos…')).toBeVisible()
	await listingHeld
	await page.clock.runFor(LISTING_TIMEOUT_MS)

	await expect(dialog.getByText('Could not list the rejected photos.')).toBeVisible()
	await page.screenshot({ path: testInfo.outputPath('rejects-timeout-small-phone.png'), animations: 'disabled' })
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await dialog.getByRole('button', { name: 'Try again' }).click()
	await expect(dialog.getByRole('radio', { name: /Library and subfolders/ })).toBeChecked()
})
