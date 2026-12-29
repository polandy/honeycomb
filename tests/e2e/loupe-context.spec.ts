// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { createFolder, exists, JPEG, upload, withCaptureTime } from './files.ts'
import { ALICE, STUB_TODAY, tile } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { answerLookalikes } from './loupe-open.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'
import { IPAD_MINI } from './touch-targets.ts'
import { WEBKIT } from './webkit.ts'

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
	await expect(loupe.locator('.loupe-title-row__name')).toBeVisible()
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

withoutSampleFiles()

test.describe('the loupe\'s source in the title row', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeAll(() => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
	})

	test.afterAll(async () => {
		await deleteUser(ALICE.username)
	})

	for (const device of DEVICES) {
		test.describe(device.name, () => {
			test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.phone, isMobile: device.phone })

			// spec: LOUPE-001.41, LOUPE-001.42
			test('names where the photo comes from per entry path in the title row, and the rating row stays put', async ({ page }, testInfo) => {
				const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`loupe-context-${name}-${device.name}.png`), animations: 'disabled' })
				const expectLine = async (loupe: Locator, levels: string[]) => {
					await expect(loupe.locator('.photo-loupe__top > *')).toHaveCount(1)
					if (!device.phone) {
						await expect(loupe.locator('header.loupe-title-row .loupe-context__segment')).toHaveText(levels)
						return
					}
					await expect(segments(loupe)).toHaveCount(0)
					const name = loupe.locator('.loupe-title-row__name button')
					await name.click()
					await expect(loupe.locator('.loupe-context__level')).toHaveText(levels)
					await name.click()
					await expect(loupe.locator('.loupe-context__sheet')).toHaveCount(0)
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
				await expectLine(loupe, [ROOT, 'Iceland', 'Day 1'])
				await expect(loupe.locator('.loupe-context__state')).toHaveText(device.phone ? [] : ['Open'])
				if (!device.phone) {
					const [pill, counts, last] = await Promise.all(['.loupe-context__state', '.loupe-title-row__place', '.loupe-context__segment--last'].map((selector) => boxOf(loupe.locator(`header.loupe-title-row ${selector}`))))
					expect(pill!.x).toBeGreaterThanOrEqual(last!.x + last!.width)
					expect(pill!.x + pill!.width).toBeLessThanOrEqual(counts!.x)
				}
				const top = await ratingRowTop(loupe)
				await shot('browse')
				if (device.phone) {
					await loupe.locator('.loupe-title-row__name button').click()
					await expect(loupe.locator('.loupe-context__level')).toHaveText([ROOT, 'Iceland', 'Day 1'])
					await expect(loupe.locator('.loupe-context__sheet-state')).toHaveText('Folder Open')
					await shot('browse-sheet')
					await loupe.locator('.loupe-title-row__name button').click()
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
				await expectLine(loupe, [ROOT, 'Iceland', 'Day 1', 'Filter: Unflagged'])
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
				await expectLine(loupe, ['Results “img”', ROOT, 'Iceland', 'Day 1'])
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
				await expectLine(loupe, ['Immich', 'Albums', ALBUM])
				await expect(loupe.locator('.loupe-context__state')).toHaveCount(0)
				expect(await ratingRowTop(loupe)).toBe(top)
				await shot('immich-album')
			})
		})
	}
})

/** The photos' long names and their folder four levels deep, so the row has to shrink its parts. */
const [FIRST_NAME, SECOND_NAME] = ['Familienfoto_Dolomiten_Hochtour_Rifugio_Lavaredo_015', 'Familienfoto_Dolomiten_Hochtour_Rifugio_Lavaredo_016'] as const
const DEEP_LEVELS = ['2026', '2026-07-18_Dolomiten-Hochtour-Tag-3-Rifugio-Lavaredo', 'Auswahl']
/** The header and photo-area heights per viewport, reject-first layout, header pinned (LOUPE-001.42). */
const HEADER_DEVICES = [
	{ name: 'ipad-landscape', width: 1180, height: 820, touch: true, header: 44, photo: 776 },
	{ name: 'ipad-portrait', width: 820, height: 1180, touch: true, header: 44, photo: 888 },
	{ name: 'phone', width: 390, height: 844, touch: true, header: 72, photo: 412 },
	{ name: 'desktop', width: 1440, height: 900, touch: false, header: 42, photo: 786 },
]
/** Half a pixel of subpixel layout between two boxes that touch. */
const EDGE = 0.5

type Box = { x: number, y: number, width: number, height: number }

/** Culls a new folder four levels deep of two long-named photos in the reject-first layout and opens the first, its guide dismissed, the app's navigation open beside it when `navigationOpen`. */
async function openDeep(page: Page, navigationOpen = false): Promise<{ loupe: Locator, folder: string }> {
	await answerLookalikes(page)
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
	await resetViewState(page)
	const levels = [`Header ${randomUUID().slice(0, 8)}`, ...DEEP_LEVELS]
	for (const [index] of levels.entries()) {
		await createFolder(page, levels.slice(0, index + 1).join('/'))
	}
	const folder = levels.join('/')
	for (const name of [FIRST_NAME, SECOND_NAME]) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	if (navigationOpen) {
		await (await navigation(page)).waitFor()
	}
	await page.getByRole('gridcell', { name: `${FIRST_NAME}, JPG only` }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await expect(loupe.getByRole('heading', { name: FIRST_NAME })).toBeAttached()
	await expect(loupe.locator('[data-painted]')).toBeAttached()
	return { loupe, folder }
}

/** Every level of the source, read from the row, or from the sheet the "…" or the name opens where the row shows fewer (LOUPE-001.41). */
async function wholePath(row: Locator): Promise<string[]> {
	await expect(row.locator('nav.loupe-context[data-fitted], .loupe-title-row__name button').first()).toBeAttached()
	const opener = row.locator('.loupe-context__more, .loupe-title-row__name button')
	if (await opener.count() === 0) {
		return row.locator('.loupe-context__segment').allTextContents()
	}
	await opener.click()
	const levels = await row.locator('.loupe-context__level').allTextContents()
	await opener.click()
	await expect(row.locator('.loupe-context__sheet')).toHaveCount(0)
	return levels.map((level) => level.trim())
}

/** A located element's box, which must be rendered. */
async function boxOf(locator: Locator): Promise<Box> {
	const box = await locator.boundingBox()
	expect(box, `${locator} has a box`).not.toBeNull()
	return box!
}

/** Whether two boxes share any area beyond a touching edge. */
const overlap = (a: Box, b: Box) => a.x + a.width - EDGE > b.x && b.x + b.width - EDGE > a.x && a.y + a.height - EDGE > b.y && b.y + b.height - EDGE > a.y

/** The visible decision control named `name`: at the edges in landscape on touch, else in the bar or the rating row. */
function control(loupe: Locator, name: 'Undo' | 'Reject' | 'Next' | 'Pick'): Locator {
	if (name === 'Pick') {
		return loupe.locator('.loupe-edges button, button.pick-toggle').filter({ hasText: 'Pick', visible: true }).first()
	}
	return loupe.locator('.loupe-edges, .loupe-bar').getByRole('button', { name, exact: true }).filter({ visible: true })
}

test.describe('the compact loupe header', () => {
	test.afterEach(async ({ page }) => {
		await putSettings(page, E2E_SETTINGS)
	})

	for (const device of HEADER_DEVICES) {
		test.describe(device.name, () => {
			test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.touch, isMobile: device.touch && device.width <= 520 })

			// spec: LOUPE-001.41, LOUPE-001.42, LOUPE-001.43, LOUPE-002.26
			test('is one row of the toolbar height, two lines on a phone, with the source in it, nothing overlaps, and a status moves nothing', async ({ page }, testInfo) => {
				const { loupe, folder } = await openDeep(page)
				expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(device.touch)
				const phone = device.width <= 520
				const top = loupe.locator('.photo-loupe__top')
				const row = top.locator('header.loupe-title-row')

				// The look-up chip has answered, so no button joins the row while it is measured.
				await expect(row.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toBeVisible()

				// One row and no strip under it.
				await expect(top.locator(':scope > *')).toHaveCount(1)
				expect(Math.round((await boxOf(top)).height)).toBe(device.header)
				expect(Math.round((await boxOf(row)).height)).toBe(device.header)
				expect(Math.round((await boxOf(loupe.locator('.photo-loupe__main'))).height)).toBe(device.photo)
				await expect(top.locator('.loupe-status-line')).toHaveCount(0)
				await expect(loupe.locator('.loupe-context')).toHaveCount(phone ? 0 : 1)
				const levels = [folder.split('/')[0], ...DEEP_LEVELS]
				expect(await wholePath(row)).toEqual(levels)
				const inline = await row.locator('.loupe-context__segment').allTextContents()
				expect(levels.slice(levels.length - inline.length), 'the row keeps the last levels, whole').toEqual(inline)
				if (phone) {
					expect(inline).toEqual([])
				}
				// A folder culled from the picker has no folder state, so no pill (the Browse case above shows one).
				await expect(row.locator('.loupe-context__state')).toHaveCount(0)

				// Every part inside the row, none over another.
				const rowBox = await boxOf(row)
				const close = row.getByRole('button', { name: 'Close loupe' })
				const name = row.locator('.loupe-title-row__name')
				const parts: [string, Box][] = [['close', await boxOf(close)], ['name', await boxOf(name)], ['counts', await boxOf(row.locator('.loupe-title-row__place'))]]
				// A row without room even for the "…" shows no path; the name opens it.
				if (!phone && await row.locator('nav.loupe-context').isVisible()) {
					parts.push(['breadcrumb', await boxOf(row.locator('nav.loupe-context'))])
				}
				for (const [label, selector] of [['save state', '.save-state'], ['kind', '.loupe-title-row__kind']] as const) {
					if (await row.locator(selector).count() > 0) {
						parts.push([label, await boxOf(row.locator(selector))])
					}
				}
				const buttons = row.locator('button:not(.loupe-context button, .loupe-title-row__name button)').filter({ visible: true })
				for (const [index, button] of (await buttons.all()).entries()) {
					if (await button.getAttribute('aria-label') !== 'Close loupe') {
						parts.push([`button ${index} ${await button.getAttribute('aria-label')}`, await boxOf(button)])
					}
				}
				for (const [label, box] of parts) {
					expect(box.x, `${label} starts inside the row`).toBeGreaterThanOrEqual(rowBox.x - EDGE)
					expect(box.y, `${label} starts inside the row`).toBeGreaterThanOrEqual(rowBox.y - EDGE)
					expect(box.x + box.width, `${label} ends inside the row`).toBeLessThanOrEqual(rowBox.x + rowBox.width + EDGE)
					expect(box.y + box.height, `${label} ends inside the row`).toBeLessThanOrEqual(rowBox.y + rowBox.height + EDGE)
				}
				for (const [index, [label, box]] of parts.entries()) {
					for (const [other, otherBox] of parts.slice(index + 1)) {
						expect(overlap(box, otherBox), `${label} and ${other} overlap`).toBe(false)
					}
				}

				// The name keeps its minimum and never sits under Close.
				const nameBox = await boxOf(name)
				const em = await name.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
				expect(nameBox.width).toBeGreaterThanOrEqual((phone ? 5 : 6) * em - EDGE)
				const closeBox = await boxOf(close)
				expect(nameBox.x).toBeGreaterThanOrEqual(closeBox.x + closeBox.width - EDGE)
				await page.screenshot({ path: testInfo.outputPath(`loupe-header-${device.name}.png`), animations: 'disabled' })

				// A status floats over the photo's top edge and moves nothing.
				const stage = loupe.locator('.photo-loupe__stage')
				const moving = [stage, control(loupe, 'Undo'), control(loupe, 'Reject'), control(loupe, 'Next'), control(loupe, 'Pick')]
				const before = await Promise.all(moving.map(boxOf))
				await control(loupe, 'Reject').click()
				await expect(loupe.getByRole('heading', { name: SECOND_NAME })).toBeAttached()
				const pill = loupe.locator('.loupe-status-line__pill')
				await expect(pill).toHaveText(`Rejected ${FIRST_NAME}`)
				await expect(pill).toBeVisible()
				expect(await Promise.all(moving.map(boxOf))).toEqual(before)
				const pillBox = await boxOf(pill)
				const main = await boxOf(loupe.locator('.photo-loupe__main'))
				expect(Math.round(pillBox.y - main.y)).toBe(8)
				expect(Math.round(pillBox.height)).toBe(28)
				expect(Math.round((await boxOf(top)).height)).toBe(device.header)
				await page.screenshot({ path: testInfo.outputPath(`loupe-header-${device.name}-status.png`), animations: 'disabled' })
				await writesSettled(page)
			})
		})
	}

	test.describe('fullscreen with the Nextcloud navigation', () => {
		test.use({ viewport: IPAD_MINI.landscape, hasTouch: true })

		// spec: LOUPE-001.43
		test('leaves Close and the name on top, with nothing of Nextcloud\'s toggle over them', { tag: WEBKIT }, async ({ page }, testInfo) => {
			const { loupe } = await openDeep(page, true)
			const row = loupe.locator('header.loupe-title-row')
			const toggle = page.locator('.app-navigation-toggle')
			await expect(toggle).toHaveAttribute('aria-expanded', 'true')
			await expect(toggle).toBeHidden()
			// WebKit's iPad emulation has no element fullscreen, so the row offers none there; the navigation case still runs.
			const fullscreen = await page.evaluate(() => Boolean(document.fullscreenEnabled || (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled))
			if (fullscreen) {
				await row.getByRole('button', { name: 'Enter fullscreen' }).click()
				await expect(row.getByRole('button', { name: 'Leave fullscreen' })).toBeVisible()
			}
			await row.getByRole('button', { name: 'Toggle Nextcloud navigation' }).click()
			await expect(loupe).toHaveClass(/photo-loupe--below-header/)
			await page.screenshot({ path: testInfo.outputPath('loupe-header-fullscreen-navigation.png'), animations: 'disabled' })

			const close = await boxOf(row.getByRole('button', { name: 'Close loupe' }))
			const name = await boxOf(row.locator('.loupe-title-row__name'))
			const hits = await page.evaluate(([closeAt, nameAt]) => [
				document.elementFromPoint(closeAt[0], closeAt[1])?.closest('button')?.getAttribute('aria-label') ?? null,
				document.elementFromPoint(nameAt[0], nameAt[1])?.closest('.loupe-title-row__name') !== null,
			], [[close.x + close.width / 2, close.y + close.height / 2], [name.x + 10, name.y + name.height / 2]] as const)
			expect(hits).toEqual(['Close loupe', true])
			await row.getByRole('button', { name: 'Toggle Nextcloud navigation' }).click()
			await expect(toggle).toBeHidden()
			if (fullscreen) {
				await row.getByRole('button', { name: 'Leave fullscreen' }).click()
			}
			await row.getByRole('button', { name: 'Close loupe' }).click()
			await expect(loupe).toHaveCount(0)
			await expect(toggle).toBeVisible()
			await writesSettled(page)
		})
	})
})
