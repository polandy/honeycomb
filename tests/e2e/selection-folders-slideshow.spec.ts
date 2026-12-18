// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page, TestInfo } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resetViewState } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'

const FIXTURES = 'tests/fixtures/selection-folders'
const fixture = (name: string) => readFileSync(`${FIXTURES}/${name}`)
const ROME = 'Library/01-city-a/IMG_3107.jpg'
const OSLO = 'Library/02-city-b/IMG_3200.jpg'
const SLIDESHOW = 'Diashow Rom 2015'
const SELECTION = 'Auswahl 2011'
const SIZES = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: 427, height: 952 }] as const

/** Two originals, a slideshow folder and a selection folder with an identical copy each, and a folder that is neither. */
const FILES: readonly (readonly [string, Buffer])[] = [
	[ROME, fixture('lightroom-original.jpg')],
	[OSLO, fixture('digikam.jpg')],
	[`Library/${SLIDESHOW}/016-IMG_3107.jpg`, fixture('lightroom-original.jpg')],
	[`Library/${SELECTION}/IMG_3200.jpg`, fixture('digikam.jpg')],
	['Library/trip-c/IMG_1.jpg', JPEG],
]

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	user = { username: `selshow-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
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

test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

async function screenshots(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.waitForFunction(() => [...document.images].every((image) => image.complete))
	for (const scheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.screenshot({ path: testInfo.outputPath(`selection-folders-slideshow-${name}-${scheme}.png`), fullPage: true, animations: 'disabled' })
	}
	await page.emulateMedia({ colorScheme: 'light' })
}

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)

/** The text of the user's file at `path`, null when there is none. */
async function textOf(page: Page, path: string): Promise<string | null> {
	const response = await page.request.get(`/remote.php/dav/files/${user.username}/${path}`, { headers: await apiHeaders(page) })
	return response.ok() ? response.text() : null
}

/** Opens the page, checks the candidate rows and scans both folders. */
async function scanBoth(page: Page): Promise<void> {
	await page.goto('/index.php/apps/honeycomb/selection-folders')
	const rows = page.locator('.scope-screen__row')
	await expect(rows).toHaveCount(2)
	await expect(rows.filter({ hasText: SLIDESHOW }).locator('.scope-screen__facts')).toHaveText('1 photo · Slideshow')
	await expect(rows.filter({ hasText: SELECTION }).locator('.scope-screen__facts')).toHaveText('1 photo')
	expect(await noSidewaysScroll(page)).toBe(true)
	await page.getByRole('button', { name: 'Select all' }).click()
	await page.getByRole('button', { name: 'Scan 2 folders' }).click()
	await expect(page.getByRole('button', { name: 'Scan again' })).toBeVisible()
}

for (const size of SIZES) {
	test.describe(`on a ${size.name}`, () => {
		test.use(size.name === 'phone' ? { hasTouch: true, isMobile: true } : {})

		// spec: SELFOLDERS-001.2, SELFOLDERS-003.9, SELFOLDERS-003.13
		test('lists a slideshow folder as a candidate and switches its kind and tag prefix', async ({ page }, testInfo) => {
			await page.setViewportSize(size)
			await page.goto('/index.php/apps/honeycomb/selection-folders')
			await expect(page.locator('.scope-screen__row')).toHaveCount(2)
			await screenshots(page, testInfo, `${size.name}-scope`)
			await scanBoth(page)

			await page.locator('.folder-list__open').filter({ hasText: SLIDESHOW }).click()
			const detail = page.locator('.folder-detail')
			const kind = detail.getByRole('group', { name: 'Kind' })
			await expect(kind.getByRole('button', { name: 'Slideshow' })).toHaveAttribute('aria-pressed', 'true')
			await expect(detail.getByText('Tag: Diashow/Rom 2015')).toBeVisible()
			expect(await noSidewaysScroll(page)).toBe(true)
			if (size.name === 'phone') {
				for (const height of await kind.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height))) {
					expect(height).toBeGreaterThanOrEqual(44)
				}
			}
			await screenshots(page, testInfo, `${size.name}-detail`)

			await kind.getByRole('button', { name: 'Selection' }).click()
			await expect(detail.getByText('Tag: Selektion/Rom 2015')).toBeVisible()
			await expect(kind.getByRole('button', { name: 'Selection' })).toHaveAttribute('aria-pressed', 'true')

			await page.goto('/index.php/apps/honeycomb/selection-folders')
			await page.locator('.folder-list__open').filter({ hasText: SLIDESHOW }).click()
			await expect(page.locator('.folder-detail').getByText('Tag: Selektion/Rom 2015')).toBeVisible()
			if (size.name === 'phone') {
				await page.locator('.folder-detail').getByRole('button', { name: 'Back to Selection folders' }).click()
			}
			await page.locator('.folder-list__open').filter({ hasText: SELECTION }).click()
			await expect(page.locator('.folder-detail').getByText('Tag: Selektion/2011')).toBeVisible()
			expect(await noSidewaysScroll(page)).toBe(true)
		})
	})
}

// spec: SELFOLDERS-004.12, SELFOLDERS-003.13
test('tags a slideshow folder under Diashow beside a selection folder and removes both tags', async ({ page }, testInfo) => {
	await page.setViewportSize(SIZES[0])
	await scanBoth(page)

	await page.locator('[data-step-tag]').click()
	const dialog = page.getByRole('dialog', { name: 'Tag 2 photos?' })
	await expect(dialog).toContainText('Adds Selektion/<trip> and Diashow/<trip> to the XMP of')
	await screenshots(page, testInfo, 'confirm')
	await dialog.getByRole('button', { name: 'Tag 2 photos' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Tagged 2 photos')

	expect(await textOf(page, `${ROME}.xmp`)).toContain('Diashow|Rom 2015')
	expect(await textOf(page, `${OSLO}.xmp`)).toContain('Selektion|2011')
	await page.locator('.folder-list__open').filter({ hasText: SLIDESHOW }).click()
	for (const button of await page.locator('.folder-detail').getByRole('group', { name: 'Kind' }).getByRole('button').all()) {
		await expect(button).toBeDisabled()
	}

	await page.getByRole('button', { name: 'Remove these tags' }).click()
	await expect(page.locator('[data-tag-run]')).toContainText('Removed the tags from 2 photos')
	expect(await textOf(page, `${ROME}.xmp`)).not.toContain('Diashow')
	expect(await textOf(page, `${OSLO}.xmp`)).not.toContain('Selektion')
})
