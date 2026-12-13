// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { appSettled, putSettings, resetViewState } from './cull.ts'
import { createFolder, exists, JPEG, upload, withCaptureTime } from './files.ts'
import { ALICE, STUB_TODAY, tile } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { logIn, occ } from './server.ts'

/** Alice's library root; the photos lie an hour apart, so they form no series and the rating row has no series slot. */
const ROOT = 'Context'
/** The stub's own album, which holds its 12 newest uploads. */
const ALBUM = 'Favourites 2026'
const DEVICES = [
	{ name: 'desktop', width: 1440, height: 900, phone: false },
	{ name: 'phone-390', width: 390, height: 844, phone: true },
]

/** The texts of the line's shown segments. */
const segments = (loupe: Locator) => loupe.locator('.loupe-context__segment')

/** The rating row's top edge in the viewport. */
async function ratingRowTop(loupe: Locator): Promise<number> {
	const box = await loupe.locator('.action-bar__row').boundingBox()
	expect(box).not.toBeNull()
	return Math.round(box!.y)
}

/** Opens the loupe on the grid's tile, dismissing the gesture guide on the `first` open. */
async function openOn(page: Page, cell: Locator, first = false): Promise<Locator> {
	await cell.click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await expect(loupe.locator('.loupe-context')).toBeVisible()
	if (first) {
		const guide = loupe.getByRole('dialog', { name: 'How to cull' })
		await guide.getByRole('button', { name: 'Got it' }).click()
		await expect(guide).toBeHidden()
	}
	return loupe
}

/** Opens the honeycomb navigation where it is folded away. */
async function navigation(page: Page): Promise<Locator> {
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	return page.getByRole('navigation', { name: 'honeycomb navigation' })
}

/** Closes the navigation where it covers the page. */
async function closeNavigation(page: Page): Promise<void> {
	const toggle = page.locator('.app-navigation-toggle')
	if ((page.viewportSize()?.width ?? 0) < 1024 && await toggle.getAttribute('aria-expanded') === 'true') {
		await toggle.click()
	}
}

test.describe('the loupe\'s context line', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeAll(() => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
	})

	test.afterAll(() => {
		occ(['user:delete', ALICE.username])
	})

	for (const device of DEVICES) {
		test.describe(device.name, () => {
			test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.phone, isMobile: device.phone })

			// spec: LOUPE-001.41
			test('names where the photo comes from per entry path in one line, and the rating row stays put', async ({ page }, testInfo) => {
				const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`loupe-context-${name}-${device.name}.png`), animations: 'disabled' })
				const expectLine = async (loupe: Locator, wide: string[], phone: string[]) => {
					await expect(segments(loupe)).toHaveText(device.phone ? phone : wide)
					await expect(loupe.locator('.loupe-context__more')).toHaveCount(device.phone && wide.length > 1 ? 1 : 0)
					const line = await loupe.locator('.loupe-context').boundingBox()
					expect(Math.round(line!.height)).toBe(32)
				}
				await resetStub()
				await logIn(page, ALICE)
				await page.goto('/index.php/apps/honeycomb/')
				await resetViewState(page)
				// Both widths share the root, so the Browse position the first run keeps is still there.
				if (!await exists(page, ROOT, ALICE.username)) {
					for (const folder of [ROOT, `${ROOT}/Iceland`, `${ROOT}/Iceland/Day 1`]) {
						await createFolder(page, folder, ALICE.username)
					}
					for (const [name, time] of [['IMG_0001', '10:00:00'], ['IMG_0002', '11:00:00']] as const) {
						await upload(page, `${ROOT}/Iceland/Day 1/${name}.jpg`, withCaptureTime(JPEG, `2026:07:18 ${time}`), ALICE.username)
					}
				}
				await putSettings(page, { libraryRoots: [`/${ROOT}`] })

				// A folder of the Browse tree.
				await page.goto('/index.php/apps/honeycomb/')
				await appSettled(page)
				await (await navigation(page)).getByRole('link', { name: 'Browse', exact: true }).click()
				const grid = page.getByRole('grid', { name: 'Photos' })
				await expect(grid.getByRole('gridcell')).toHaveCount(2)
				await closeNavigation(page)
				let loupe = await openOn(page, grid.getByRole('gridcell').first(), true)
				await expectLine(loupe, [ROOT, 'Iceland', 'Day 1'], ['Day 1'])
				await expect(loupe.locator('.loupe-context__state')).toHaveText(device.phone ? [] : ['Open'])
				const top = await ratingRowTop(loupe)
				await shot('browse')
				if (device.phone) {
					await loupe.getByRole('button', { name: 'Show the whole path' }).click()
					await expect(loupe.locator('.loupe-context__level')).toHaveText([ROOT, 'Iceland', 'Day 1'])
					await expect(loupe.locator('.loupe-context__sheet-state')).toHaveText('Folder Open')
					await shot('browse-sheet')
					await loupe.getByRole('button', { name: 'Show the whole path' }).click()
				}
				await page.keyboard.press('Escape')
				await expect(loupe).toBeHidden()

				// The same folder's grid with a flag filter.
				if (!await page.locator('.flag-filter').isVisible()) {
					await page.locator('.grid-toolbar').getByRole('button', { name: /^Filters/ }).click()
				}
				await page.locator('.flag-filter').getByRole('button', { name: 'Unflagged' }).click()
				await expect(grid.getByRole('gridcell')).toHaveCount(2)
				loupe = await openOn(page, grid.getByRole('gridcell').first())
				await expectLine(loupe, [ROOT, 'Iceland', 'Day 1', 'Filter: Unflagged'], ['Filter: Unflagged'])
				expect(await ratingRowTop(loupe)).toBe(top)
				await shot('filter')
				await page.keyboard.press('Escape')
				await expect(loupe).toBeHidden()

				// A search result.
				if (device.phone) {
					await page.locator('.grid-toolbar').getByRole('button', { name: 'Search', exact: true }).click()
				}
				const field = page.getByRole('searchbox', { name: 'Search folders and photos' })
				await field.fill('img')
				await field.press('Enter')
				await expect(page.locator('.search-strip')).toHaveAttribute('data-state', 'done')
				loupe = await openOn(page, grid.getByRole('gridcell').nth(1))
				await expect(loupe.locator('.loupe-title-row__count')).toHaveText('2 / 2 results')
				await expectLine(loupe, ['Results “img”', ROOT, 'Iceland', 'Day 1'], ['Day 1'])
				expect(await ratingRowTop(loupe)).toBe(top)
				await shot('search')
				await page.keyboard.press('Escape')
				await expect(loupe).toBeHidden()

				// An Immich album.
				await page.clock.setFixedTime(STUB_TODAY)
				await page.goto('/index.php/apps/honeycomb/')
				await (await navigation(page)).getByRole('button', { name: 'Immich', exact: true }).click()
				await expect(page.getByRole('main')).toContainText('3,660 of 3,660 photos')
				await (await navigation(page)).getByRole('button', { name: new RegExp(`^${ALBUM}`) }).click()
				await expect(page.getByRole('main')).toContainText('12 of 12 photos')
				await closeNavigation(page)
				loupe = await openOn(page, tile(page, 1))
				await expectLine(loupe, ['Immich', 'Albums', ALBUM], [ALBUM])
				await expect(loupe.locator('.loupe-context__state')).toHaveCount(0)
				expect(await ratingRowTop(loupe)).toBe(top)
				await shot('immich-album')
			})
		})
	}
})
