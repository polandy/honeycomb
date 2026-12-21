// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { expectAccessible, SCHEMES } from './a11y.ts'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { endCardButtons, switchToCull } from './end-card.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { logIn, occ, trackRequests } from './server.ts'
import { expectTouchTargets } from './touch-targets.ts'

/** Two folders side by side in the tree, Alps first. */
const PHOTOS: Record<string, number> = { Alps: 2, Trip: 1 }
const ROOT = 'Library'
const DEVICES: Record<string, BrowserContextOptions> = {
	desktop: { viewport: { width: 1440, height: 900 } },
	'ipad-mini-portrait': { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
	'pixel-portrait': { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true },
}

test.use({ storageState: { cookies: [], origins: [] } })

let user = { username: '', password: '' }
let drainRequests = async (): Promise<void> => {}
const fileIds: Record<string, number[]> = {}
const consoleErrors: string[] = []
const positionPuts: { path: string, fileId: number | null }[] = []

test.beforeEach(async ({ page }) => {
	drainRequests = trackRequests(page)
	consoleErrors.length = 0
	positionPuts.length = 0
	page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()))
	page.on('request', (request) => {
		const position = request.method() === 'PUT' && request.url().endsWith('/view-state') ? request.postDataJSON()?.viewState?.browse_position : undefined
		if (position !== undefined) {
			positionPuts.push({ path: position.path, fileId: position.fileId })
		}
	})
	user = { username: `step-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	for (const [folder, photos] of Object.entries(PHOTOS)) {
		fileIds[folder] = []
		for (let photo = 1; photo <= photos; photo++) {
			// Hours apart, so the photos form no series and its hint stays away.
			fileIds[folder]!.push(await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, withCaptureTime(JPEG, `2026:10:12 1${photo}:00:00`), user.username))
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

// SQLite refuses the deletion while a request of the page still writes, such as a preview render.
test.afterEach(async () => {
	await drainRequests()
	occ(['user:delete', user.username])
})

/** Opens Browse from the navigation, which opens the tree's first folder. */
async function openBrowse(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	// Browse opens the first folder of the summaries Folders shows.
	await expect(page.getByRole('button', { name: 'More for Trip' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(name, () => {
		test.use(device)

		// spec: BROWSE-003.1, BROWSE-003.2, BROWSE-003.4, BROWSE-003.5, BROWSE-003.6, GRID-001.36, LOUPE-001.37, BROWSE-003.24
		test('steps from the grid\'s end row and the loupe\'s end card to the next folder and back by Alt+Up', async ({ page }, testInfo) => {
			await openBrowse(page)
			await switchToCull(page)
			const grid = page.getByRole('grid', { name: 'Photos' })
			const endRow = page.locator('.grid-end-row')
			await expect(endRow).toContainText('End of Alps')
			await expect(endRow.getByRole('button', { name: /^Next folder: Trip ›/ })).toBeVisible()
			await endRow.scrollIntoViewIfNeeded()
			await page.screenshot({ path: testInfo.outputPath(`grid-end-row-${name}.png`) })

			await grid.getByRole('gridcell', { name: /^IMG_0002/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
			await expect(card).toContainText('0 of 2 decided.')
			expect(await endCardButtons(card)).toEqual(['Mark done and open next ›', 'Mark done', 'Back to the last photo', 'Next folder Trip'])

			// A held key's repeat and further presses leave the card open and the folder unchanged.
			await page.keyboard.down('ArrowRight')
			await page.keyboard.down('ArrowRight')
			await page.keyboard.up('ArrowRight')
			await page.keyboard.press('ArrowRight')
			await page.keyboard.press('ArrowDown')
			await page.keyboard.press('ArrowLeft')
			await page.keyboard.press('Space')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await card.getByRole('button', { name: 'Next folder Trip' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
			await expect(card).toBeHidden()
			await page.keyboard.press('ArrowRight')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of the library.')
			expect(await endCardButtons(card)).toEqual(['Mark done', 'Back to the grid', 'Back to the last photo', 'Previous folder Alps'])

			await page.keyboard.press('Alt+ArrowUp')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await expect(card).toBeHidden()
			await page.keyboard.press('Escape')
			await expect(loupe).toBeHidden()

			await page.keyboard.press('Alt+ArrowDown')
			await expect(grid.getByRole('gridcell')).toHaveCount(1)
			await expect(endRow).toContainText('End of Trip')
			await expect(endRow.getByRole('button')).toHaveText(['Mark done', /^Previous folder: Alps ‹/])
			expect(consoleErrors.filter((text) => text.includes('Could not focus'))).toEqual([])
			const tripPuts = positionPuts.filter((put) => put.path === `/${ROOT}/Trip`)
			expect(tripPuts.length).toBeGreaterThan(0)
			expect(tripPuts.every((put) => put.fileId === null || fileIds.Trip!.includes(put.fileId))).toBe(true)
		})

		// spec: BROWSE-003.17
		test('opens the previous folder from the grid\'s end row and the loupe\'s end card', async ({ page }, testInfo) => {
			await openBrowse(page)
			const grid = page.getByRole('grid', { name: 'Photos' })
			const endRow = page.locator('.grid-end-row')
			await expect(endRow).toContainText('End of Alps')
			await expect(endRow.getByRole('button', { name: /^Previous folder/ })).toHaveCount(0)

			await endRow.getByRole('button', { name: /^Next folder: Trip ›/ }).click()
			await expect(grid.getByRole('gridcell')).toHaveCount(1)
			await expect(endRow).toContainText('End of Trip')
			if (name === 'pixel-portrait') {
				await expectTouchTargets(endRow, 'grid end row on a phone')
			}
			await page.screenshot({ path: testInfo.outputPath(`grid-end-row-previous-${name}.png`) })
			await endRow.getByRole('button', { name: /^Previous folder: Alps ‹/ }).click()
			await expect(grid.getByRole('gridcell')).toHaveCount(2)
			await expect(endRow).toContainText('End of Alps')

			await endRow.getByRole('button', { name: /^Next folder: Trip ›/ }).click()
			await grid.getByRole('gridcell', { name: /^IMG_0001/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			await card.getByRole('button', { name: 'Previous folder Alps' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await expect(card).toBeHidden()
		})

		// spec: BROWSE-003.18, STATS-001.96
		test('shows the bar of rejected, unflagged and picked on the loupe\'s end card in Cull', async ({ page }, testInfo) => {
			if (name === 'ipad-mini-portrait') {
				await page.setViewportSize({ width: 1133, height: 744 })
			}
			await openBrowse(page)
			if (name === 'pixel-portrait') {
				// A phone keeps the view switch in the More menu.
				await page.locator('.grid-toolbar').getByRole('button', { name: 'More', exact: true }).click()
				await page.getByRole('button', { name: 'Switch to Cull view' }).click()
			} else {
				await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Cull' }).click()
			}
			await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0001/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
			await page.keyboard.press('x')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of Alps.')
			await expect(card.locator('.flag-split__word')).toHaveText(['1 rejected', '1 unflagged', '0 picked'])
			await expect(card.locator('.flag-split__stay')).toHaveText('1 of 2 photos stay · reject rate 50%')
			await expect(card.getByRole('img', { name: '1 rejected, 1 unflagged, 0 picked' })).toBeVisible()
			const viewport = page.viewportSize()!
			const box = (await card.boundingBox())!
			expect(box.y).toBeGreaterThanOrEqual(0)
			expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
			if (name !== 'desktop') {
				await expectTouchTargets(card, `end card in Cull on ${name}`)
			}
			await page.screenshot({ path: testInfo.outputPath(`end-card-counts-${name}.png`), animations: 'disabled' })
		})

		// spec: BROWSE-004.9
		test('reopens the folder of a Browse position put without a leading slash after a reload', async ({ page }) => {
			const put = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', {
				data: { viewState: { browse_position: { path: `${ROOT}/Trip`, subfolders: false, fileId: null } } },
				headers: await apiHeaders(page),
			})
			expect(put.status(), await put.text()).toBe(200)
			expect((await put.json()).viewState.browse_position.path).toBe(`/${ROOT}/Trip`)

			await page.goto('/index.php/apps/honeycomb/')
			await appSettled(page)
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await toggle.click()
			}
			await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
			await expect(page.locator('.grid-end-row')).toContainText('End of Trip')
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
		})

		// spec: BROWSE-003.9, BROWSE-003.11, BROWSE-003.12, BROWSE-003.15
		test('marks the folder done and opens the next from the loupe\'s end card', async ({ page }, testInfo) => {
			await openBrowse(page)
			await switchToCull(page)
			const endRow = page.locator('.grid-end-row')
			await expect(endRow).toContainText('End of Alps')
			await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0002/ }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await page.keyboard.press('ArrowRight')
			const card = loupe.locator('.loupe-end-card')
			await expect(card.getByRole('button', { name: 'Mark done and open next ›' })).toBeVisible()
			const viewport = page.viewportSize()!
			const box = (await card.boundingBox())!
			expect(box.x).toBeGreaterThanOrEqual(0)
			expect(box.y).toBeGreaterThanOrEqual(0)
			expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
			expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
			if (name === 'pixel-portrait') {
				await expectTouchTargets(card, 'loupe end card on a phone')
			}
			for (const scheme of SCHEMES) {
				await page.emulateMedia({ colorScheme: scheme })
				await expectAccessible(page, `loupe end card, ${name}, ${scheme}`)
				await page.screenshot({ path: testInfo.outputPath(`loupe-end-card-${name}-${scheme}.png`), animations: 'disabled' })
			}

			await card.getByRole('button', { name: 'Mark done and open next ›' }).click()
			await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
			await expect(page.getByText('Marked Alps done with 2 photos undecided')).toBeVisible()
			await page.keyboard.press('ArrowRight')
			await expect(card.locator('.loupe-end-card__title')).toHaveText('End of the library.')
			expect(await endCardButtons(card)).toEqual(['Mark done', 'Back to the grid', 'Back to the last photo', 'Previous folder Alps'])

			await page.keyboard.press('Alt+ArrowUp')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
			await expect(endRow).toContainText(/End of Alps\s*Done/)
			await page.keyboard.press('ArrowRight')
			await expect(card).toContainText(/Done \d{4}-\d{2}-\d{2}/)
			expect(await endCardButtons(card)).toEqual(['Open next folder ›', 'Reopen', 'Back to the last photo', 'Next folder Trip'])
			for (const scheme of SCHEMES) {
				await page.emulateMedia({ colorScheme: scheme })
				await page.screenshot({ path: testInfo.outputPath(`loupe-end-card-done-${name}-${scheme}.png`), animations: 'disabled' })
			}
		})
	})
}
