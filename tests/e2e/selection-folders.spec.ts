// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { addUser, containerShell, deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const fixture = (name: string) => readFileSync(`${FIXTURES}/${name}`)
const ORIGINAL = 'Library/01-city-a/IMG_3107.jpg'
const SELECTION = 'Library/selektion-trip-a-2010'
const PHONE = { width: 427, height: 952 }
/** The small phone, the phone and the tablet no page may scroll sideways on. */
const NARROW = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }] as const
const SCAN_JOB = 'OCA\\Honeycomb\\BackgroundJob\\ScanSelectionFolders'
const READ_AHEAD_JOB = 'OCA\\Honeycomb\\BackgroundJob\\ReadSelectionFoldersAhead'
/** More library photos than one chunk reads (`ScanService::CHUNK`), so the scan needs a second run. */
const FILLER_PHOTOS = 120

/** The library of the test's user: two originals, a selection folder with a copy of every class, a second one, and a best-of folder. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[ORIGINAL, fixture('lightroom-original.jpg')],
	['Library/02-city-b/IMG_3200.jpg', fixture('digikam.jpg')],
	[`${SELECTION}/016-IMG_3107.jpg`, fixture('resaved.jpg')],
	[`${SELECTION}/017-IMG_3107.jpg`, fixture('lightroom-original.jpg')],
	[`${SELECTION}/018-IMG_3200.jpg`, fixture('digikam.jpg')],
	[`${SELECTION}/019-IMG_3107.jpg`, fixture('edited-one-pixel.jpg')],
	[`${SELECTION}/020-landscape.jpg`, JPEG],
	['Library/Auswahl 2011/IMG_3200.jpg', fixture('digikam.jpg')],
	['Library/best-of-2014/IMG_1.jpg', fixture('not-a-photo.jpg')],
]

const scopeRows = (page: Page) => page.locator('.scope-screen__row')

/** Ticks the row of the named folder by its label; the native checkbox sits under it. */
const tickRow = (page: Page, name: string) => scopeRows(page).filter({ hasText: name }).locator('.checkbox-content').click()

/** Ticks the two selection folders, not the best-of one. */
async function tickScope(page: Page): Promise<void> {
	await tickRow(page, 'Auswahl 2011')
	await tickRow(page, 'selektion-trip-a-2010')
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `selfolders-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	await addUser(user)
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folders = new Set(FILES.map(([path]) => path.slice(0, path.lastIndexOf('/'))))
	for (const folder of ['Library', ...folders]) {
		await createFolder(page, folder, user.username)
	}
	for (const [path, content] of FILES) {
		await upload(page, path, content, user.username)
	}
})

/** Empty photos in the library, written on the server's disk and scanned in: faster than an upload each. */
async function fillLibrary(): Promise<void> {
	containerShell(`mkdir -p "/var/www/html/data/${user.username}/files/Library/filler" && for n in $(seq 1 ${FILLER_PHOTOS}); do : > "/var/www/html/data/${user.username}/files/Library/filler/IMG_$n.jpg"; done`)
	await occ(['files:scan', '--path', `/${user.username}/files/Library/filler`])
}

/** Runs the scan's background job now, as cron would. */
async function runScanJob(): Promise<void> {
	const jobs = JSON.parse(await occ(['background-job:list', `--class=${SCAN_JOB}`, '--output=json'])) as { id: number }[]
	expect(jobs).toHaveLength(1)
	await occ(['background-job:execute', String(jobs[0]?.id), '--force-execute'])
}

/** Expects the page not to scroll sideways and no button of `area` to end past the viewport. */
async function expectNoOverflow(page: Page, area: string): Promise<void> {
	expect(await page.evaluate((selector) => {
		const width = document.documentElement.clientWidth
		const past = [...document.querySelectorAll(`${selector}, ${selector} button, ${selector} p`)].filter((element) => element.getBoundingClientRect().right > width + 1)
		return { sideways: document.scrollingElement!.scrollWidth > width, past: past.map((element) => element.textContent) }
	}, area)).toEqual({ sideways: false, past: [] })
}

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Runs the reading ahead now, whatever its interval. */
async function readAhead(): Promise<void> {
	const jobs = JSON.parse(await occ(['background-job:list', `--class=${READ_AHEAD_JOB}`, '--output=json'])) as { id: number }[]
	expect(jobs).toHaveLength(1)
	await occ(['background-job:execute', String(jobs[0]!.id), '--force-execute'])
}

/** A light and a dark screenshot of the page for the pull request. */
async function screenshots(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.waitForFunction(() => [...document.images].every((image) => image.complete))
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

/** The ETag of the user's file at `path`. */
async function etagOf(page: Page, path: string): Promise<string> {
	const response = await page.request.fetch(`/remote.php/dav/files/${user.username}/${path}`, { method: 'PROPFIND', headers: await apiHeaders(page, { Depth: '0' }), data: '<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>' })
	const etag = /<d:getetag>&quot;(.+?)&quot;<\/d:getetag>/.exec(await response.text())?.[1]
	expect(etag).toBeDefined()
	return etag!
}

// spec: SELFOLDERS-001.12
test('ticks one folder to scan only it, and Select all ticks every row', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await expect(scopeRows(page)).toHaveCount(3)
	await expect(scopeRows(page).getByRole('checkbox', { checked: true })).toHaveCount(0)

	await page.getByRole('button', { name: 'Select all' }).click()
	await expect(scopeRows(page).getByRole('checkbox', { checked: true })).toHaveCount(3)
	await expect(page.getByRole('button', { name: 'Scan 3 folders' })).toBeEnabled()
	await page.getByRole('button', { name: 'Select none' }).click()
	await expect(scopeRows(page).getByRole('checkbox', { checked: true })).toHaveCount(0)

	await tickRow(page, 'Auswahl 2011')
	await page.getByRole('button', { name: 'Scan 1 folder' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await expect(page.locator('.folder-list__row')).toHaveCount(1)
	await expect(page.locator('.folder-list__row')).toContainText('Auswahl 2011')
})

// spec: SELFOLDERS-002.34
test('says how many files are read ahead without sideways scrolling', async ({ page }, testInfo) => {
	await page.route('**/selection-folders/read-ahead', (route) => route.fulfill({ json: { readAhead: { done: 12400, total: 50800 } } }))
	for (const viewport of NARROW) {
		await page.setViewportSize(viewport)
		await page.goto('/index.php/apps/honeycomb/selection-folders')
		await expect(page.getByText('Reading ahead for a faster scan: 12,400 of 50,800 files')).toBeVisible()
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
		const past = await page.locator('.scope-screen, .scope-screen *').evaluateAll((all) => all.filter((each) => each.getBoundingClientRect().right > window.innerWidth + 0.5).map((each) => each.className))
		expect(past).toEqual([])
		await screenshots(page, testInfo, `read-ahead-${viewport.width}`)
	}
})

// spec: SELFOLDERS-002.30, SELFOLDERS-002.34
test('drops the line once the background job read everything, and the scan finds its matches', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await expect(page.getByText('Reading ahead for a faster scan starts soon')).toBeVisible()
	await readAhead()
	const answered = page.waitForResponse('**/selection-folders/read-ahead')
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	expect(await (await answered).json()).toEqual({ readAhead: null })
	await expect(scopeRows(page)).toHaveCount(3)
	await expect(page.locator('.scope-screen__ahead')).toHaveCount(0)

	await tickScope(page)
	await page.getByRole('button', { name: 'Scan 2 folders' }).click()
	await expect(page.locator('[data-totals]')).toContainText('3 identical, 1 re-encoded, 1 edited, 1 no original')
})

// spec: SELFOLDERS-001.1, SELFOLDERS-001.2, SELFOLDERS-001.4, SELFOLDERS-002.14, SELFOLDERS-002.15, SELFOLDERS-002.19, SELFOLDERS-003.1, SELFOLDERS-003.2, SELFOLDERS-003.4, SELFOLDERS-003.5, SELFOLDERS-003.7, SELFOLDERS-003.12
test('scans the ticked folders with Pause and Resume and shows the preview beside the open folder on a desktop', async ({ page }, testInfo) => {
	await fillLibrary()
	const etag = await etagOf(page, ORIGINAL)
	await page.goto('/index.php/apps/honeycomb/')
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Selection folders' }).click()
	await expect(page.getByRole('heading', { name: 'Selection folders' })).toBeVisible()

	await expect(scopeRows(page)).toHaveCount(3)
	await expect(page.getByText('Found by name in your library · 3 folders')).toBeVisible()
	await expect(scopeRows(page).filter({ hasText: 'best-of-2014' })).toContainText('not a selection?')
	await expect(scopeRows(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
	await expect(page.getByRole('button', { name: 'Scan 0 folders' })).toBeDisabled()
	await expect(page.getByText('Tick at least one folder')).toBeVisible()
	await tickScope(page)
	await screenshots(page, testInfo, 'scope-desktop')

	let runs = 0
	let hold!: (answer: () => Promise<void>) => void
	// The first chunk runs on the server; its answer waits, as if the chunk were still in flight.
	const held = new Promise<() => Promise<void>>((resolve) => (hold = resolve))
	await page.route('**/selection-folders/scans/*/run', async (route) => {
		runs++
		if (runs === 1) {
			const response = await route.fetch()
			hold(() => route.fulfill({ response }))
			return
		}
		await route.continue()
	})
	await page.getByRole('button', { name: 'Scan 2 folders' }).click()
	const answerFirst = await held
	await page.getByRole('button', { name: 'Pause' }).click()
	await expect(page.getByRole('button', { name: 'Pausing…' })).toBeVisible()
	await answerFirst()
	await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
	expect(runs).toBe(1)
	await page.getByRole('button', { name: 'Resume' }).click()

	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	const totals = page.locator('[data-totals]')
	await expect(totals).toContainText('2 folders · 6 photos')
	await expect(totals).toContainText('3 identical, 1 re-encoded, 1 edited, 1 no original')
	await expect(page.locator('.folder-list__row')).toHaveCount(2)

	await page.locator('.folder-list__open').filter({ hasText: 'selektion-trip-a-2010' }).click()
	await expect(page.locator('.folder-list__open[aria-current="true"]')).toContainText('selektion-trip-a-2010')
	const detail = page.locator('.folder-detail')
	await expect(detail.getByRole('heading', { name: 'trip-a-2010' })).toBeVisible()
	await expect(detail.getByText('Tag: Selektion/trip-a-2010')).toBeVisible()
	await expect(detail.getByText('Trip folder: 01-city-a, 02-city-b')).toBeVisible()
	await expect(detail.locator('[data-copy]')).toHaveCount(5)
	expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
	await screenshots(page, testInfo, 'preview-desktop')

	await detail.locator('[data-chip="edited"]').click()
	await expect(detail.locator('[data-copy]')).toHaveCount(1)
	await expect(detail.locator('.pair-card__note')).toHaveText('pixels differ · 3 copies')
	await detail.locator('[data-chip="all"]').click()

	const identical = detail.locator('.pair-card[data-class="identical"]').first()
	await identical.getByRole('button', { name: 'More' }).click()
	await page.getByRole('menuitem', { name: 'Exclude' }).click()
	await expect(identical).toContainText('Excluded')
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await page.locator('.folder-list__open').filter({ hasText: 'selektion-trip-a-2010' }).click()
	await expect(page.locator('.folder-detail .pair-card[data-class="identical"]').filter({ hasText: 'Excluded' })).toHaveCount(1)

	expect(await etagOf(page, ORIGINAL)).toBe(etag)
})

/** The screens a pair is looked at on: a phone, a small tablet and a desktop. */
const PHOTOS = '**/selection-folders/photos'
const VIEWING = [{ width: 390, height: 844 }, { width: 744, height: 1133 }, { width: 1280, height: 800 }] as const

// spec: SELFOLDERS-003.6, SELFOLDERS-003.14, SELFOLDERS-003.15
test('a pair opens in the compare and a copy without original in the loupe, both leaving the page as it was', async ({ page }, testInfo) => {
	const etag = await etagOf(page, ORIGINAL)
	const selectionEtag = await etagOf(page, SELECTION)
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await tickScope(page)
	await page.getByRole('button', { name: 'Scan 2 folders' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await page.locator('.folder-list__open').filter({ hasText: 'selektion-trip-a-2010' }).click()
	const detail = page.locator('.folder-detail')
	const pair = detail.getByRole('button', { name: 'Compare 017-IMG_3107.jpg with IMG_3107.jpg' })
	const alone = detail.getByRole('button', { name: 'Open 020-landscape.jpg' })
	const compare = page.getByRole('dialog', { name: 'Compare 2 photos' })
	const loupe = page.getByRole('dialog', { name: 'Loupe' })

	for (const viewport of VIEWING) {
		await page.setViewportSize(viewport)
		// A trial click scrolls the button clear of the footer, as the real one would.
		await pair.click({ trial: true })
		const before = await pair.boundingBox()
		await screenshots(page, testInfo, `pairs-${viewport.width}`)
		// The answer is held back, so the pair is seen while it opens.
		let release = () => {}
		const answered = new Promise<void>((resolve) => (release = resolve))
		await page.route(PHOTOS, async (route) => {
			await answered
			await route.continue()
		})
		await pair.click({ trial: true })
		await pair.click()
		await expect(pair).toHaveAttribute('aria-busy', 'true')
		expect(await pair.boundingBox()).toEqual(before)
		await screenshots(page, testInfo, `opening-${viewport.width}`)
		release()
		await expect(compare.getByText('A · 017-IMG_3107')).toBeVisible()
		await expect(compare.getByText('B · IMG_3107')).toBeVisible()
		await expect(compare.getByRole('button', { name: /^(Pick|Reject|Unflag|Undo)/ })).toHaveCount(0)
		await page.keyboard.press('x')
		await expectNoOverflow(page, '.compare-two')
		await screenshots(page, testInfo, `compare-${viewport.width}`)
		await compare.getByRole('button', { name: 'Close' }).click()
		await expect(compare).toHaveCount(0)
		await page.unroute(PHOTOS)
		await expect(pair).toBeFocused()
		expect(await pair.boundingBox()).toEqual(before)

		await alone.click({ trial: true })
		const place = await alone.boundingBox()
		await alone.click()
		await expect(loupe).toBeVisible()
		await page.keyboard.press('p')
		await expectNoOverflow(page, '.photo-loupe')
		await screenshots(page, testInfo, `loupe-${viewport.width}`)
		await page.keyboard.press('Escape')
		await expect(loupe).toHaveCount(0)
		await expect(alone).toBeFocused()
		expect(await alone.boundingBox()).toEqual(place)
		await expectNoOverflow(page, '.selection-folders')
	}
	// Nothing was decided: no file or sidecar of the selection folder changed, and no photo carries a flag.
	expect([await etagOf(page, ORIGINAL), await etagOf(page, SELECTION)]).toEqual([etag, selectionEtag])
	const listing = await page.request.get('/index.php/apps/honeycomb/api/v1/entries', { params: { path: SELECTION }, headers: await apiHeaders(page, {}) })
	const { entries } = await listing.json() as { entries: { flag: string | null }[] }
	expect(entries.map((entry) => entry.flag)).toEqual([null, null, null, null, null])

	await page.request.fetch(`/remote.php/dav/files/${user.username}/${ORIGINAL}`, { method: 'DELETE', headers: await apiHeaders(page, {}) })
	await pair.click()
	await expect(page.getByText('IMG_3107.jpg is gone, or you cannot read it. Scan again to update the list.')).toBeVisible()
	await expect(compare).toHaveCount(0)
	await expect(detail).toBeVisible()
})

/** Starts a scan of the two selection folders whose page chunks never reach the server; answers the scan and counts the chunks. */
async function startHeldScan(page: Page): Promise<{ scan: object, chunks: () => number }> {
	let chunks = 0
	await page.route('**/selection-folders/scans/*/run', () => {
		chunks++
	})
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await tickScope(page)
	const started = page.waitForResponse((response) => response.url().endsWith('/selection-folders/scans') && response.request().method() === 'POST')
	await page.getByRole('button', { name: 'Scan 2 folders' }).click()
	const scan = await (await started).json() as object
	return { scan, chunks: () => chunks }
}

/** Answers the user's run and the last scan as a run that failed at its start. */
async function showFailed(page: Page, scan: object): Promise<void> {
	const failed = { ...scan, state: 'failed' }
	await page.route('**/selection-folders/scans/run', (route) => route.fulfill({ json: { scan: failed } }))
	await page.route('**/selection-folders/scans/latest', async (route) => {
		const answer = await route.fetch()
		await route.fulfill({ response: answer, json: { ...await answer.json() as object, scan: failed } })
	})
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await expect(page.locator('[data-interrupted-scan]')).toContainText('The scan failed at 0 of 6 photos.')
}

// spec: SELFOLDERS-001.6, SELFOLDERS-002.16
test('the scan ends on the server with its page closed, shows on every page meanwhile and its result is there on return', async ({ page }, testInfo) => {
	const { chunks } = await startHeldScan(page)
	await expect(page.getByText('The scan runs on the server. You can close this window.')).toBeVisible()

	await page.goto('/index.php/apps/honeycomb/')
	await page.locator('[data-jobs-trigger]').click()
	const row = page.locator('[data-job-row]')
	await expect(row).toContainText('Selection folder scan')
	await expect(row.getByRole('button', { name: 'Pause' })).toBeVisible()
	await expect(row.getByRole('button', { name: 'Stop' })).toBeVisible()
	await screenshots(page, testInfo, 'job-running')

	await page.goto('about:blank')
	await runScanJob()
	const before = chunks()
	await page.goto('/index.php/apps/honeycomb/selection-folders')

	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await expect(page.locator('[data-totals]')).toContainText('2 folders · 6 photos')
	await expect(page.locator('[data-totals]')).toContainText('3 identical, 1 re-encoded, 1 edited, 1 no original')
	expect(chunks()).toBe(before)
})

// spec: SELFOLDERS-002.42
test('an ended scan leaves the job list for good on Dismiss and keeps its result', async ({ page }) => {
	await startHeldScan(page)
	await page.goto('about:blank')
	await runScanJob()
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	await page.locator('[data-jobs-trigger]').click()
	const dismissed = page.waitForResponse((response) => response.url().endsWith('/selection-folders/scans/run') && response.request().method() === 'DELETE')
	await page.locator('[data-job-row]').getByRole('button', { name: 'Dismiss' }).click()
	expect((await dismissed).status()).toBe(200)

	const read = page.waitForResponse((response) => response.url().endsWith('/selection-folders/scans/run'))
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	expect(await (await read).json()).toEqual({ scan: null })
	await expect(page.locator('[data-totals]')).toBeVisible()
	await expect(page.locator('[data-jobs-trigger]')).toHaveCount(0)
})

// spec: SELFOLDERS-002.39
test('a scan that failed offers Resume in the job list, which ends it', async ({ page }, testInfo) => {
	const { scan } = await startHeldScan(page)
	await showFailed(page, scan)
	await page.locator('[data-jobs-trigger]').click()
	const resume = page.locator('[data-job-row]').getByRole('button', { name: 'Resume' })
	await expect(resume).toBeVisible()
	await screenshots(page, testInfo, 'job-failed')

	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await resume.click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
	await expect(page.locator('[data-totals]')).toContainText('2 folders · 6 photos')
	await expect(page.locator('[data-interrupted-scan]')).toHaveCount(0)
})

// spec: SELFOLDERS-002.16, SELFOLDERS-002.39
test('a running and a failed scan fit a small phone, a phone and a tablet', async ({ page }, testInfo) => {
	const { scan } = await startHeldScan(page)
	await expect(page.locator('[data-close-window]')).toBeVisible()
	for (const viewport of NARROW) {
		await page.setViewportSize(viewport)
		await expectNoOverflow(page, '.selection-folders')
		await screenshots(page, testInfo, `running-${viewport.width}`)
	}
	await showFailed(page, scan)
	for (const viewport of NARROW) {
		await page.setViewportSize(viewport)
		await expectNoOverflow(page, '.selection-folders')
	}
	await screenshots(page, testInfo, 'failed-1194')
})

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true })

	// spec: SELFOLDERS-001.3, SELFOLDERS-002.14, SELFOLDERS-003.11, SELFOLDERS-003.10
	test('scans and opens a folder as its own view', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE)
		await page.goto('/index.php/apps/honeycomb/selection-folders')
		await expect(scopeRows(page)).toHaveCount(3)
		await tickScope(page)
		await screenshots(page, testInfo, 'scope-phone')

		await page.getByRole('button', { name: 'Scan 2 folders' }).click()
		await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
		await expect(page.locator('[data-totals]')).toContainText('2 folders · 6 photos')
		await screenshots(page, testInfo, 'preview-phone')

		await page.locator('.folder-list__open').filter({ hasText: 'Auswahl 2011' }).click()
		await expect(page.locator('.folder-list')).toBeHidden()
		const detail = page.locator('.folder-detail')
		await expect(detail.getByText('Tag: Selektion/2011')).toBeVisible()
		await detail.getByRole('button', { name: 'Edit tag' }).click()
		await detail.getByRole('textbox').fill('Asia/2009')
		await expect(detail.getByText('A tag name cannot contain "/".')).toBeVisible()
		await detail.getByRole('textbox').fill('Asia 2009')
		await detail.getByRole('button', { name: 'Save' }).click()
		await expect(detail.getByText('Tag: Selektion/Asia 2009')).toBeVisible()
		expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true)
		for (const box of await detail.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height))) {
			expect(box).toBeGreaterThanOrEqual(44)
		}
		await screenshots(page, testInfo, 'detail-phone')

		await detail.getByRole('button', { name: 'Back to Selection folders' }).click()
		await expect(page.locator('.folder-list')).toBeVisible()
	})
})
