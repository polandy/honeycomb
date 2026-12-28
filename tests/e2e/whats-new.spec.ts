// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { withoutWhatsNew } from '../smoke/without-whats-new.ts'
import { accessibilityFaults, SCHEMES, settled } from './a11y.ts'
import { appSettled, focusTaken, putSettings } from './cull.ts'
import { apiHeaders, createFolder, JPEG } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { touchTargetFaults } from './touch-targets.ts'

const APP = '/index.php/apps/honeycomb/'
const VIEW_STATE = `${APP}api/v1/view-state`
const ROOT = '/Photos'
const COVER = { fileId: 9901, mtime: 1, sidecarIds: [] }
/** A day outside December and January, so the navigation shows no year-review hint on any date. */
const NO_YEAR_REVIEW = new Date(2026, 5, 15, 12)
/** The widths the page must fit without scrolling sideways, the narrowest a phone at 200 %. */
const FITS = [{ width: 320, height: 640 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 1194, height: 834 }]
/** The sizes of the pictures for the pull request. */
const PICTURES = [{ width: 390, height: 844 }, { width: 744, height: 1133 }, { width: 1280, height: 800 }]
const FOLDERS = ['Autumn walk', 'Harbour', 'Lisbon', 'Studio', 'Wedding', 'Winter', 'Zoo'].map((name, index) => ({ fileId: 9100 + index, root: ROOT, path: `${ROOT}/${name}`, photos: 18, bytes: 3_000_000, rawBytes: 0, picked: 10, rejected: 3, undecided: 5, unflagged: 5, bursts: 0, oldest: 1_600_000_000, newest: 1_600_000_100, lastActivity: null, previews: [COVER], shotDays: [], permissions: 31, done: null }))

/** Releases far above the installed one, so the file's own sections never mix in; newest first. */
const RELEASES = [
	{ version: '9.4.0', points: [['Edit your photos.', 'Light, colour and detail, with Auto as a start.', 'Loupe > Edit'], ['Export an edited photo.', 'As a download or into a Nextcloud folder, several photos at once.', 'Edit > Export'], ['Copy an edit.', 'Choose the settings, then paste them on other photos.', 'Edit > Copy settings'], ['Tips on every control.', 'Hover, focus or hold a control to read its name.', 'everywhere']] },
	{ version: '9.3.0', points: [['Videos beside the photos.', 'The videos of a folder stand next to its photos.', 'Browse']] },
	{ version: '9.2.0', points: [['Find duplicates.', 'See the same photo in two folders and keep one.', 'Duplicates']] },
	{ version: '9.1.0', points: [['See your year.', 'The photos you decided, month by month.', 'Statistics']] },
]
const HEADINGS = { newest: ['Edit your photos', 'Export an edited photo', 'Copy an edit'], older: ['Videos beside the photos'] }

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `new-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await page.clock.setFixedTime(NO_YEAR_REVIEW)
	await page.route('**/apps/honeycomb/api/v1/library/folders?**', (route) => route.fulfill({ json: { folders: FOLDERS, nextCursor: null, withoutPhotos: 0, scanning: null } }))
	await page.route(`**/apps/honeycomb/api/v1/image?fileId=${COVER.fileId}&**`, (route) => route.fulfill({ contentType: 'image/jpeg', body: JPEG }))
	await logIn(page, user)
	await createFolder(page, 'Photos', user.username)
	await createFolder(page, 'Photos/Harbour', user.username)
	await putSettings(page, { libraryRoots: [ROOT] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** The built script with the test's releases put before the file's own, whichever quotes the bundler wrote the text in. */
function withReleases(script: string): string {
	return script.replace(/(languages: en(\\n|\n)since: [\d.]+)/, (_all, header: string, newline: string) => {
		const sections = RELEASES.map(({ version, points }) => [`## ${version}`, '### en', ...points.map(([title, text, place]) => `- **${title}** ${text} \\\`${place}\\\``)].join(newline))
		return [header, ...sections].join(newline)
	})
}

/** Opens the app as if `version` were installed, with the test's releases in its text. */
async function openAs(page: Page, version: string): Promise<void> {
	await page.unroute(/\/apps\/honeycomb\/$/)
	await page.route(/\/apps\/honeycomb\/$/, async (route) => {
		const response = await route.fetch()
		await route.fulfill({ response, body: (await response.text()).replace(/data-version="[^"]*"/, `data-version="${version}"`) })
	})
	await page.unroute(/\/js\/honeycomb-main-[^/]+\.mjs/)
	await page.route(/\/js\/honeycomb-main-[^/]+\.mjs/, async (route) => {
		const response = await route.fetch()
		await route.fulfill({ response, body: withReleases(await response.text()) })
	})
	await page.goto(APP)
	await appSettled(page)
	await expect(page.getByRole('article', { name: 'Harbour' })).toBeVisible()
}

/** Stores the version the user saw last. */
async function storeSeen(page: Page, version: string): Promise<void> {
	const stored = await page.request.put(VIEW_STATE, { data: { viewState: { whats_new_seen: version } }, headers: await apiHeaders(page) })
	expect(stored.status(), await stored.text()).toBe(200)
}

/** The seen version the server holds. */
async function seenOf(page: Page): Promise<string | null> {
	return (await (await page.request.get(VIEW_STATE, { headers: await apiHeaders(page) })).json()).viewState.whats_new_seen
}

/** Runs `action` and answers the seen version the server holds once the app's write of it is through. */
async function storedBy(page: Page, action: () => Promise<void>): Promise<string | null> {
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/view-state') && response.request().method() === 'PUT' && response.request().postData()?.includes('whats_new_seen') === true)
	await action()
	expect((await saved).status()).toBe(200)
	return seenOf(page)
}

const notice = (page: Page): Locator => page.getByRole('region', { name: 'What\'s new' })
/** What a screen reader hears from the app's one status region. */
const heard = (page: Page): Locator => page.getByRole('status').filter({ hasText: 'What\'s new in honeycomb' })

// spec: APP-007.4, APP-007.5, APP-007.10
test('first use shows nothing; the update shows the news once', async ({ page }) => {
	expect(await storedBy(page, () => openAs(page, '9.3.0'))).toBe('9.3.0')
	await expect(notice(page)).toHaveCount(0)

	await openAs(page, '9.4.0')
	await expect(notice(page).getByRole('strong')).toHaveText(HEADINGS.newest)
	await expect(notice(page)).toContainText('honeycomb 9.4.0')
	await expect(heard(page)).toHaveCount(1)
	expect(await seenOf(page)).toBe('9.3.0')

	expect(await storedBy(page, () => notice(page).getByRole('button', { name: 'Got it' }).click())).toBe('9.4.0')
	await expect(notice(page)).toHaveCount(0)

	await openAs(page, '9.4.0')
	await expect(notice(page)).toHaveCount(0)
})

// spec: APP-007.5, APP-007.11, SETTINGS-001.46
test('skipped versions show newest first, at most three; About has them all', async ({ page }) => {
	await storeSeen(page, '9.0.0')
	await openAs(page, '9.4.0')

	await expect(notice(page).getByRole('heading', { level: 3 })).toHaveText(['9.4.0', '9.3.0', '9.2.0'])
	expect(await storedBy(page, () => notice(page).getByRole('button', { name: 'More in About' }).click())).toBe('9.4.0')

	const dialog = page.getByRole('dialog', { name: 'Settings' })
	await focusTaken(dialog)
	await expect(dialog.getByRole('heading', { name: 'About' })).toBeInViewport()
	await expect(dialog.getByRole('button', { name: /^What's new in 9\./ })).toHaveText(['9.4.0', '9.3.0', '9.2.0', '9.1.0'])
	await expect(dialog.getByText('Tips on every control')).toBeVisible()
	await dialog.getByRole('button', { name: 'What\'s new in 9.1.0' }).click()
	await expect(dialog.getByText('The photos you decided, month by month.')).toBeVisible()
	await expect(notice(page)).toHaveCount(0)
})

// spec: APP-007.6
test('a rollback shows nothing, nor does the update after it', async ({ page }) => {
	await storeSeen(page, '9.4.0')
	for (const version of ['9.3.0', '9.4.0']) {
		await openAs(page, version)
		await expect(notice(page)).toHaveCount(0)
		expect(await seenOf(page)).toBe('9.4.0')
	}
})

// spec: APP-007.9
test('the smoke and acceptance suites see no notice and store no version', async ({ page, context }) => {
	await withoutWhatsNew(context)
	const writes: string[] = []
	page.on('request', (request) => request.method() === 'PUT' && request.url().endsWith('/view-state') && writes.push(request.postData() ?? ''))
	await openAs(page, '9.4.0')
	await expect(page.getByRole('button', { name: /^About honeycomb/ })).toHaveCount(0)
	expect([await seenOf(page), writes]).toEqual([null, []])

	await storeSeen(page, '9.3.0')
	await openAs(page, '9.4.0')
	await expect(notice(page)).toHaveCount(0)
	expect(await seenOf(page)).toBe('9.3.0')
})

// spec: APP-007.10, APP-007.13
test('it moves nothing and takes no focus; Escape closes it and gives the focus back', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await storeSeen(page, '9.3.0')
	await openAs(page, '9.4.0')
	await expect(notice(page)).toBeVisible()
	expect(await page.evaluate(() => document.activeElement?.closest('.whats-new') ?? null)).toBeNull()
	expect(await notice(page).evaluate((card) => getComputedStyle(card).transitionDuration)).toBe('0s')
	const row = page.getByRole('article', { name: 'Harbour' })
	const before = await row.boundingBox()

	await notice(page).getByRole('button', { name: 'Got it' }).focus()
	const tooltip = page.getByRole('tooltip')
	await expect(tooltip).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(tooltip).toBeHidden()
	await expect(notice(page)).toBeVisible()
	expect(await storedBy(page, () => page.keyboard.press('Escape'))).toBe('9.4.0')

	await expect(notice(page)).toHaveCount(0)
	expect(await row.boundingBox()).toEqual(before)
	expect(await page.evaluate(() => document.activeElement?.classList.contains('folders-screen'))).toBe(true)
})

for (const scheme of SCHEMES) {
	// spec: APP-007.13
	test(`the notice and About fit every width and are accessible, ${scheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme })
		await storeSeen(page, '9.1.0')
		await page.setViewportSize(PICTURES[0]!)
		await openAs(page, '9.4.0')
		const about = page.getByRole('dialog', { name: 'Settings' })

		/** Nothing scrolls sideways or lies past the viewport at any width; a picture of each size is kept. */
		const fits = async (part: Locator, name: string, subject = part) => {
			for (const size of FITS) {
				await page.setViewportSize(size)
				await settled(page)
				expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth), `${name} at ${size.width}`).toBeLessThanOrEqual(0)
				expect(await part.evaluate((root) => [root, ...root.querySelectorAll('*')].filter((element) => {
					const { width, left, right } = element.getBoundingClientRect()
					return width > 0 && element.closest('.hidden-visually') === null && (left < -0.5 || right > window.innerWidth + 0.5)
				}).map((element) => element.className.toString())), `${name} at ${size.width}`).toEqual([])
			}
			for (const size of PICTURES) {
				await page.setViewportSize(size)
				await settled(page)
				await subject.scrollIntoViewIfNeeded()
				await page.screenshot({ path: test.info().outputPath(`${name}-${size.width}-${scheme}.png`), animations: 'disabled' })
			}
			expect.soft(await accessibilityFaults(page, `${name}, ${scheme}`)).toEqual([])
		}

		await fits(notice(page), 'notice')
		await page.setViewportSize(PICTURES[0]!)
		await notice(page).getByRole('button', { name: 'More in About' }).click()
		await focusTaken(about)
		await expect(about.getByRole('button', { name: 'What\'s new in 9.4.0' })).toBeInViewport()
		await fits(about, 'about', about.getByText('Every change on GitHub'))
	})
}

test.describe('on a touch screen', () => {
	test.use({ hasTouch: true, isMobile: true })

	// spec: APP-007.5, APP-007.13
	test('a phone shows the headings only, and each control takes a finger', async ({ page }) => {
		await page.setViewportSize(PICTURES[0]!)
		await storeSeen(page, '9.2.0')
		await openAs(page, '9.4.0')

		await expect(notice(page).getByRole('strong')).toHaveText([...HEADINGS.newest, ...HEADINGS.older])
		await expect(notice(page).getByText('Light, colour and detail')).toBeHidden()
		expect(await touchTargetFaults(notice(page))).toEqual([])
		await notice(page).getByRole('button', { name: 'Got it' }).tap()
		await expect(notice(page)).toHaveCount(0)
	})
})
