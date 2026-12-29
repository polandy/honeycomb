// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { accessibilityFaults } from './a11y.ts'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { endCardButtons } from './end-card.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

const ROOT = 'Library'
/** A title of two lines, so a shorter one in its place would show as a jump. */
const FIRST = '2026-08-15 Summer holiday at grandmas house in Lauterbrunnen day 3 rainy afternoon at the Staubbach falls'
const LAST = '2026-08-17 Zoo at the end of the library with a name as long as the first one, so that its title wraps too'
const FOLDER_ROWS = '**/apps/honeycomb/api/v1/library/folders?**'
const FOLDER_SCAN = '**/apps/honeycomb/api/v1/library/scan'
const VIEWPORTS = {
	'small-phone': { width: 360, height: 800 },
	phone: { width: 390, height: 844 },
	pixel: { width: 412, height: 915 },
	'tablet-portrait': { width: 744, height: 1133 },
	tablet: { width: 1194, height: 834 },
	desktop: { width: 1440, height: 900 },
}
/** The widths every way the read ends is measured at; the others prove the card's fit on one. */
const JUMP_WIDTHS = new Set([412, 744, 1440])
/** What must not move or change its size when the answer comes. */
const FIXED = ['.loupe-end-card', '.loupe-end-card__title', '.loupe-end-card__slot', '.end-card-summary', '.end-card-actions', '.end-card-actions > :nth-child(1)', '.end-card-actions > :nth-child(2)', '.end-card-actions > :nth-child(3)', '.end-card-actions > :nth-child(4)', '.end-card-actions > :nth-child(5)']
/** Each read of the tree or its scan, what the card offers while it is held, and what it offers and says after. */
const READS = [
	{ name: 'next', hold: 'rows', held: ['Back to the last photo'], folder: FIRST, answer: 'answer', buttons: ['Mark done and open next ›', 'Mark done', 'Back to the last photo', `Next folder ${LAST}`], line: '' },
	{ name: 'library-end', hold: 'rows', held: ['Back to the last photo'], folder: LAST, answer: 'answer', buttons: ['Mark done', 'Back to the grid', 'Back to the last photo', `Previous folder ${FIRST}`], line: 'End of the library.' },
	{ name: 'failed', hold: 'rows', held: ['Back to the last photo'], folder: FIRST, answer: 'fail', buttons: ['Back to the grid', 'Back to the last photo'], line: 'The folders could not be read.' },
	{ name: 'scan-library-end', hold: 'scan', held: ['Back to the last photo', `Previous folder ${FIRST}`], folder: LAST, answer: 'answer', buttons: ['Mark done', 'Back to the grid', 'Back to the last photo', `Previous folder ${FIRST}`], line: 'End of the library.' },
] as const

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `read-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, `${ROOT}/${FIRST}`, `${ROOT}/${LAST}`]) {
		await createFolder(page, path, user.username)
	}
	await upload(page, `${ROOT}/${FIRST}/IMG_0001.jpg`, JPEG, user.username)
	await upload(page, `${ROOT}/${LAST}/IMG_0002.jpg`, JPEG, user.username)
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
	// The first read summarises the folders, so the held one answers with all of them.
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: `More for ${LAST}` })).toBeVisible()
	await appSettled(page)
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Holds the read of the folder rows until the returned function answers it, or fails it. */
async function holdFolderRows(page: Page): Promise<(answer: 'answer' | 'fail') => void> {
	let release: (answer: 'answer' | 'fail') => void = () => {}
	const held = new Promise<'answer' | 'fail'>((resolve) => (release = resolve))
	await page.route(FOLDER_ROWS, async (route) => {
		if (await held === 'fail') {
			await route.fulfill({ status: 500, json: {} })
		} else {
			await route.continue()
		}
	})
	return release
}

/** Answers the folder rows as not yet scanned and holds the scan until the returned function answers it. */
async function holdFolderScan(page: Page): Promise<() => void> {
	let release: () => void = () => {}
	const held = new Promise<void>((resolve) => (release = resolve))
	let scanned = false
	await page.route(FOLDER_ROWS, async (route) => {
		const response = await route.fetch()
		const rows = await response.json() as Record<string, unknown>
		await route.fulfill({ response, json: scanned ? rows : { ...rows, scanning: { done: 0, total: 1 } } })
	})
	await page.route(FOLDER_SCAN, async (route) => {
		await held
		scanned = true
		await route.fulfill({ json: { scanning: { done: 1, total: 1 } } })
	})
	return release
}

/** Opens the folder by its cull address and steps past its one photo while the folder tree is not complete. */
async function openEndCard(page: Page, folder: string): Promise<Locator> {
	// A new document, so the rows are read anew.
	await page.goto('about:blank')
	await page.goto(`/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [`/${ROOT}/${folder}`], subfolders: false }))}`)
	await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first().click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: /^IMG_/ })).toBeVisible()
	await page.keyboard.press('ArrowRight')
	const card = loupe.locator('.loupe-end-card')
	await expect(card.locator('.loupe-end-card__title')).toHaveText(`End of ${folder}.`)
	await expect(card).toHaveAttribute('aria-busy', 'true')
	return card
}

/** Where each fixed part of the card stands. */
async function places(card: Locator): Promise<Record<string, unknown>> {
	return card.evaluate((element, parts) => Object.fromEntries(parts.map((part) => {
		const found = element.matches(part) ? element : element.querySelector(part)
		const { x, y, width, height } = found!.getBoundingClientRect()
		return [part, [x, y, width, height].map((value) => Math.round(value))]
	})), FIXED)
}

/** Asserts that the page does not scroll sideways and no part of the card passes the viewport. */
async function expectInside(page: Page, card: Locator) {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }))
	expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
	const beyond = await card.locator('*').evaluateAll((elements, width) => elements.filter((element) => element.getBoundingClientRect().right > width).map((element) => element.className), page.viewportSize()!.width)
	expect(beyond).toEqual([])
}

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
	test.describe(device, () => {
		test.use({ viewport })

		for (const { name, hold, held, folder, answer, buttons, line } of READS.filter((read) => read.name === 'next' || read.hold === 'scan' || JUMP_WIDTHS.has(viewport.width))) {
			// spec: BROWSE-003.29, BROWSE-003.30, BROWSE-003.31, LOUPE-001.37
			test(`shows the end card at once while the folder tree is read and moves nothing when the read ends: ${name}`, async ({ page }, testInfo) => {
				const release = hold === 'scan' ? await holdFolderScan(page) : await holdFolderRows(page)
				const card = await openEndCard(page, folder)
				// The previous folder shows as soon as the rows are in.
				await expect(card.locator('.end-card-actions button')).toHaveCount(held.length)
				expect(await endCardButtons(card)).toEqual(held)
				const before = await places(card)
				await expectInside(page, card)
				expect(await accessibilityFaults(page, `end card while the tree is read, ${device}`)).toEqual([])
				await page.screenshot({ path: testInfo.outputPath(`end-card-${name}-held-${device}.png`), animations: 'disabled' })

				release(answer)
				await expect(card).not.toHaveAttribute('aria-busy')
				expect(await endCardButtons(card)).toEqual(buttons)
				await expect(card.locator('.loupe-end-card__slot')).toHaveText(line)
				await expect(card.locator('.loupe-end-card__title')).toHaveText(`End of ${folder}.`)
				await expect(card.locator('[data-end-placeholder], [data-count-placeholder]')).toHaveCount(0)
				expect(await places(card)).toEqual(before)
				await expectInside(page, card)
				await page.screenshot({ path: testInfo.outputPath(`end-card-${name}-${device}.png`), animations: 'disabled' })
			})
		}
	})
}
