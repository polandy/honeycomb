// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, rawWithCaptureTime, upload, withCaptureTime } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'
import { switchView } from './view-switch.ts'

const ROOT = 'Library'
const SHORT = '2026-08-14 Alps'
const LONG = '2026-08-15 Summer holiday at grandmas house in Lauterbrunnen day 3 rainy afternoon at the Staubbach falls'
const NO_RAW = '2026-08-16 Phone'
const LAST = '2026-08-17 Zoo'
const JPG = withCaptureTime(JPEG, '2026:08:14 10:00:00')
const NEF = rawWithCaptureTime('2026:08:14 10:00:00')
/** Each folder's one photo: a RAW+JPEG pair, but only a JPEG in the phone's folder. */
const FILES: Record<string, Record<string, Buffer>> = {
	[SHORT]: { 'IMG_0001.jpg': JPG, 'IMG_0001.NEF': NEF },
	[LONG]: { 'IMG_0002.jpg': JPG, 'IMG_0002.NEF': NEF },
	[NO_RAW]: { 'IMG_0003.jpg': JPG },
	[LAST]: { 'IMG_0004.jpg': JPG },
}
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1280, height: 800 } },
	phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
const SUMMARY_HEIGHT = 191

/** A size as the app writes it in English, e.g. "62.3 kB". */
const kilobytes = (bytes: number) => new Intl.NumberFormat('en', { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 1 }).format(bytes / 1024)

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `sum-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await createFolder(page, ROOT, user.username)
	for (const [folder, files] of Object.entries(FILES)) {
		await createFolder(page, `${ROOT}/${folder}`, user.username)
		for (const [name, content] of Object.entries(files)) {
			await upload(page, `${ROOT}/${folder}/${name}`, content, user.username)
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Opens Browse on the first folder in the Cull view and its loupe on the one photo. */
async function openCullLoupe(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: `More for ${LAST}` })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	const grid = page.getByRole('grid', { name: 'Photos' })
	await expect(grid.getByRole('gridcell')).toHaveCount(1)
	await switchView(page, 'Cull')
	await grid.getByRole('gridcell', { name: /^IMG_0001/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
	return loupe
}

/** The summary lines that are cut or wrap, by their class; none is expected. */
function brokenLines(card: Locator): Promise<string[]> {
	return card.locator('.end-card-summary__facts > span, .flag-split__stay, .flag-split__legend, .end-card-summary__point').evaluateAll((lines) => lines
		.filter((line) => line.scrollWidth > line.clientWidth + 1 || line.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(line).fontSize))
		.map((line) => line.className))
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-003.20, BROWSE-003.21, BROWSE-003.24, BROWSE-003.25
		test('keeps the primary in one place for a short title, a long title and a folder without RAW, with the facts on one line', async ({ page }, testInfo) => {
			const loupe = await openCullLoupe(page)
			const card = loupe.locator('.loupe-end-card')
			const primary = card.locator('.end-card-actions__primary')
			const positions: Record<string, unknown> = {}
			/** Checks the shown card of `folder`, its facts line and its lines, and notes where its primary is. */
			const measure = async (folder: string, facts: [string, string]) => {
				await expect(card.locator('.loupe-end-card__title')).toHaveText(`End of ${folder}.`)
				await expect(card).toBeFocused()
				await expect(card.locator('.flag-split')).toBeVisible()
				await expect(card.locator('.end-card-summary__raw')).toHaveText(facts[0])
				await expect(card.locator('.end-card-summary__size')).toHaveText(facts[1])
				await expect(primary).toHaveAccessibleName(/^Mark done and open next ›/)
				expect(await brokenLines(card)).toEqual([])
				expect((await card.locator('.end-card-summary').boundingBox())!.height).toBeCloseTo(SUMMARY_HEIGHT, 0)
				positions[folder] = await primary.boundingBox()
				await page.screenshot({ path: testInfo.outputPath(`end-card-summary-${name}-${folder.slice(11, 16)}.png`), animations: 'disabled' })
			}

			// The pair is rejected, so its bytes go; the flag shows before the card opens.
			await page.keyboard.press('x')
			await expect(loupe.getByRole('group', { name: 'Flag' }).getByRole('button', { name: 'Reject' })).toHaveAttribute('aria-pressed', 'true')
			await page.keyboard.press('ArrowRight')
			await measure(SHORT, ['0 RAW stay of 1', `${kilobytes(JPG.length + NEF.length)} → ${kilobytes(0)}`])
			const shortTitle = (await card.locator('.loupe-end-card__title').boundingBox())!.height
			await card.getByRole('tab', { name: 'Details' }).click()
			await expect(card.locator('.end-card-summary__details')).toContainText('1 · 1 RAW+JPEG')
			expect(await primary.boundingBox()).toEqual(positions[SHORT])
			await card.getByRole('tab', { name: 'Summary' }).click()
			if (name === 'phone') {
				await expectTouchTargets(card, 'end card summary on a phone')
				const back = card.getByRole('button', { name: 'Back to the last photo' })
				await expect(back.locator('.end-card-actions__short')).toBeVisible()
				await expect(back.locator('.end-card-actions__long')).toBeHidden()
			}

			await card.getByRole('button', { name: `Next folder ${LONG}` }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			await measure(LONG, ['1 RAW stay of 1', `${kilobytes(JPG.length + NEF.length)} → ${kilobytes(JPG.length + NEF.length)}`])
			// The long title takes two lines and the neighbours drop the words they share.
			expect((await card.locator('.loupe-end-card__title').boundingBox())!.height).toBeGreaterThan(1.5 * shortTitle)
			await expect(card.locator('.end-card-actions__name')).toHaveText(['2026-08-14 Alps', '2026-08-16 Phone'])

			await card.getByRole('button', { name: `Next folder ${NO_RAW}` }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			await measure(NO_RAW, ['No RAW files', `${kilobytes(JPG.length)} → ${kilobytes(JPG.length)}`])

			expect(positions[LONG]).toEqual(positions[SHORT])
			expect(positions[NO_RAW]).toEqual(positions[SHORT])
		})
	})
}

const SHEET_DEVICES: Record<string, BrowserContextOptions> = {
	phone: DEVICES.phone!,
	'tablet-portrait': { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
	desktop: DEVICES.desktop!,
}

/** The card's buttons whose centre another element covers, by their text. */
function coveredButtons(card: Locator): Promise<string[]> {
	return card.locator('button').evaluateAll((buttons) => buttons
		.filter((button) => {
			const { x, y, width, height } = button.getBoundingClientRect()
			return !button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
		})
		.map((button) => button.textContent!.trim()))
}

for (const [name, device] of Object.entries(SHEET_DEVICES)) {
	test.describe(`${name} with the info panel open`, () => {
		test.use(device)

		// spec: LOUPE-001.48
		test('keeps every button of the end card reachable and brings the panel back', async ({ page }, testInfo) => {
			const loupe = await openCullLoupe(page)
			const card = loupe.locator('.loupe-end-card')
			const primary = card.locator('.end-card-actions__primary')
			const back = card.getByRole('button', { name: 'Back to the last photo' })
			const panel = loupe.getByRole('complementary', { name: 'Photo info' })
			await page.keyboard.press('ArrowRight')
			await expect(card).toBeFocused()
			const closed = await primary.boundingBox()
			await back.click()
			await page.keyboard.press('i')
			await expect(panel).toBeVisible()

			await page.keyboard.press('ArrowRight')
			await expect(card).toBeFocused()

			for (const colorScheme of ['light', 'dark'] as const) {
				await page.emulateMedia({ colorScheme })
				expect(await coveredButtons(card)).toEqual([])
				expect(await primary.boundingBox()).toEqual(closed)
				expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
				await page.screenshot({ path: testInfo.outputPath(`end-card-info-${name}-${colorScheme}.png`), animations: 'disabled' })
			}
			await back.click()
			await expect(panel).toBeVisible()
		})
	})
}
