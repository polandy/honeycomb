// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { E2E_SETTINGS, putSettings } from './cull.ts'
import { expectTouchTargets } from './touch-targets.ts'

const APP = '/index.php/apps/honeycomb/'
const PAGE = '/index.php/apps/honeycomb/duplicates'
const PAIRS = /\/apps\/honeycomb\/api\/v1\/duplicates\/folders\?/
const VIEWPORTS = { 'desktop-1440x900': { width: 1440, height: 900 }, 'tablet-1194x834': { width: 1194, height: 834 }, 'phone-390x844': { width: 390, height: 844 } }
const LONG = 'Photos/Handy-Backup 2020/DCIM/Camera'
/** The most characters the phone budget keeps of a whole path (src/logic/folder-pairs.ts). */
const PHONE_BUDGET = 26
const TOUCH_TARGET_PX = 44
const PHONE_MAX = 767
const TABLET_MAX = 1199

const side = (folderId: number, path: string, kind: string, coverage: number) => ({ folderId, path, kind, overridden: false, pictures: 420, copies: 412, bytes: 4100, coverage })
const pair = (id: string, a: ReturnType<typeof side>, b: ReturnType<typeof side>, over: Record<string, unknown> = {}) => ({ id, groups: 412, copies: 824, bytes: 8_000_000_000, savedBytes: 3_900_000_000, tiers: { exact: 400, same: 12 }, decide: 0, check: 0, moreFolders: 0, state: 'no-rule', keep: null, a, b, ...over })
const ANSWER = {
	pairs: [
		pair('501-502', side(501, 'Photos/2020/2020-08 Gardasee', 'trip', 98), side(502, LONG, 'backup', 100), { decide: 3 }),
		pair('503-504', side(503, 'Photos/2015/2015-04 Rom', 'trip', 71), side(504, 'Photos/Diashow Rom 2015', 'slideshow', 100), { state: 'selection', savedBytes: 640_000_000 }),
		pair('505-506', side(505, 'Photos/2023/2023-07 Sommer', 'trip', 64), side(506, 'Exporte/web', 'export', 100), { savedBytes: 210_000_000 }),
	],
	total: 3,
}

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** Sets the library roots; the page must have loaded once for its request token. */
async function setRoots(page: Page, roots: string[]): Promise<void> {
	await page.goto(APP)
	await putSettings(page, { libraryRoots: roots })
}

/** Answers the folder pairs with `body` and opens the page. */
async function openPairs(page: Page, body: unknown): Promise<void> {
	await page.route(PAIRS, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }))
	await setRoots(page, ['/Photos', '/Exporte'])
	await page.goto(PAGE)
}

/** Chooses `label` in the select with the data hook. */
async function pick(page: Page, hook: string, label: string): Promise<void> {
	await page.locator(`[${hook}]`).getByRole('combobox').click()
	await page.getByRole('option', { name: label, exact: true }).click()
}

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
	for (const scheme of ['light', 'dark'] as const) {
		test.describe(`${device} ${scheme}`, () => {
			test.use({ viewport, colorScheme: scheme, hasTouch: true, isMobile: true })

			// spec: DUPLICATES-004.15
			test('lays out the folder pairs without sideways scroll and with 44 px targets', async ({ page }, testInfo) => {
				await openPairs(page, ANSWER)
				const rows = page.locator('[data-folder-pair]')
				await expect(rows).toHaveCount(3)

				expect(await noSidewaysScroll(page)).toBe(true)
				await expectTouchTargets(page.locator('.duplicates'), `${device} ${scheme}`, { except: /^hit area 44×\d+: input ""/ })
				for (const control of await page.locator('.folder-pairs__select, .folder-pairs__search').all()) {
					expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(TOUCH_TARGET_PX)
				}
				const long = rows.first().locator('[data-path-shown]').last()
				const shown = (await long.textContent())!
				if (viewport.width <= PHONE_MAX) {
					expect(shown.length).toBeLessThanOrEqual(PHONE_BUDGET)
				}
				if (viewport.width > TABLET_MAX) {
					expect(shown).toBe(LONG)
				} else if (viewport.width > PHONE_MAX) {
					expect(shown).toBe('Photos/Handy-Backup 2020/…/Camera')
				} else {
					expect(shown).toBe('Photos/…/DCIM/Camera')
				}
				await expect(rows.first().locator('[data-path-full]').last()).toHaveText(LONG)
				await page.screenshot({ path: testInfo.outputPath(`duplicates-folder-pairs-${device}-${scheme}.png`), animations: 'disabled' })
			})
		})
	}
}

test.use({ viewport: VIEWPORTS['desktop-1440x900'] })
// spec: DUPLICATES-004.10
test('reads two pairs that differ only in a middle segment as different text', async ({ page }) => {
	const trip = 'Photos/Backups/2023-09-trip'
	await openPairs(page, {
		pairs: [
			pair('601-602', side(601, trip, 'trip', 98), side(602, 'Photos/Backups/2023-09-trip/Camera-Body-Nikon/64G/170_CAM', 'backup', 100)),
			pair('603-604', side(603, trip, 'trip', 98), side(604, 'Photos/Backups/2023-09-trip/Camera-Body-Nikon/128G/170_CAM', 'backup', 100), { savedBytes: 1 }),
		],
		total: 2,
	})
	const rows = page.locator('[data-folder-pair]')
	await expect(rows).toHaveCount(2)
	const first = await rows.nth(0).locator('[data-path-shown]').last().textContent()
	const second = await rows.nth(1).locator('[data-path-shown]').last().textContent()
	expect(first).toContain('64G')
	expect(second).toContain('128G')
	expect(first).not.toBe(second)
})

for (const device of ['phone-390x844', 'desktop-1440x900'] as const) {
	test.describe(`${device} rows that would read alike`, () => {
		const touch = device === 'phone-390x844'
		test.use({ viewport: VIEWPORTS[device], hasTouch: touch, isMobile: touch })

		// spec: DUPLICATES-004.16
		test('keeps the differing segment and wraps instead of scrolling sideways', async ({ page }, testInfo) => {
			const trip = 'Photos/2023-09-trip'
			const between = (card: string) => `Photos/Shared-holiday-archive-2023/${card}/Shared-camera-card-backup/170_CAM`
			const cards = ['64G', '128G', 'Card-of-the-first-camera-of-Anna-in-the-summer', 'Card-of-the-second-camera-of-Ben-in-the-winter']
			await openPairs(page, {
				pairs: cards.map((card, index) => pair(`${index}`, side(601, trip, 'trip', 98), side(602 + index, between(card), 'backup', 100), { savedBytes: cards.length - index })),
				total: cards.length,
			})
			const shown = page.locator('[data-folder-pair] [data-path-shown]')
			await expect(shown).toHaveCount(2 * cards.length)

			for (const [index, card] of cards.entries()) {
				await expect(shown.nth(2 * index + 1)).toHaveText(`Photos/…/${card}/…/170_CAM`)
			}
			expect(await noSidewaysScroll(page)).toBe(true)
			const outside = await page.locator('.duplicates *').evaluateAll((elements) => elements.filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth + 1).map((element) => element.className))
			expect(outside).toEqual([])
			await shown.last().scrollIntoViewIfNeeded()
			await page.screenshot({ path: testInfo.outputPath(`duplicates-folder-pairs-alike-${device}.png`), animations: 'disabled' })
		})
	})
}

// spec: DUPLICATES-004.5
test('names the open pair\'s own totals on the group tabs', async ({ page }, testInfo) => {
	const open = pair('501-502', side(501, 'Photos/2020/2020-08 Gardasee', 'trip', 98), side(502, LONG, 'backup', 100), { groups: 600, tiers: { exact: 400, same: 200 } })
	await page.route(/\/apps\/honeycomb\/api\/v1\/duplicates\?(offset|limit)/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: [], total: 0 }) }))
	await openPairs(page, { pairs: [open], total: 1 })

	await page.locator('[data-folder-pair]').first().click()

	const tabs = page.getByRole('tablist', { name: 'Kind of duplicate' }).getByRole('tab')
	await expect(tabs).toHaveText(['All 600', 'Exact copies 400', 'Same image 200'])
	await page.screenshot({ path: testInfo.outputPath('duplicates-pair-tab-totals.png'), animations: 'disabled' })
})

// spec: DUPLICATES-004.13
test('names a row by both full paths and tells the kinds and the state in words', async ({ page }) => {
	await openPairs(page, ANSWER)

	const first = page.getByRole('button', { name: /^Photos\/2020\/2020-08 Gardasee and Photos\/Handy-Backup 2020\/DCIM\/Camera, 824 copies/ })
	await expect(first).toBeVisible()
	await expect(first).toContainText('Trip')
	await expect(first).toContainText('Backup')
	await expect(first).toContainText('Needs a decision (3)')
	await expect(page.getByRole('button', { name: /Diashow Rom 2015/ })).toContainText('Handled in Selection folders')
})

// spec: DUPLICATES-004.11
test('filters by kind, search and needs a decision', async ({ page }) => {
	await openPairs(page, ANSWER)
	const rows = page.locator('[data-folder-pair]')
	await expect(rows).toHaveCount(3)

	await pick(page, 'data-folder-kind', 'Export')
	await expect(rows).toHaveCount(1)
	await pick(page, 'data-folder-kind', 'All kinds')
	await page.getByRole('searchbox', { name: 'Search a folder' }).fill('rom')
	await expect(rows).toHaveCount(1)
	await page.getByRole('searchbox', { name: 'Search a folder' }).fill('nothing like it')
	await expect(page.getByText('No pair matches.')).toBeVisible()
	await page.getByRole('searchbox', { name: 'Search a folder' }).fill('')
	await page.locator('.folder-pairs__toolbar').getByText('Needs a decision').click()
	await expect(page.getByRole('checkbox', { name: 'Needs a decision' })).toBeChecked()
	await expect(rows).toHaveCount(1)
	await page.locator('.folder-pairs__toolbar').getByText('Needs a decision').click()
	await expect(page.getByRole('checkbox', { name: 'Needs a decision' })).not.toBeChecked()
	await pick(page, 'data-folder-root', '/Exporte')
	await expect(rows).toHaveCount(1)
})

// spec: DUPLICATES-004.15
test('walks the page with the keyboard alone and opens a pair', async ({ page }) => {
	await openPairs(page, ANSWER)
	await expect(page.locator('[data-folder-pair]')).toHaveCount(3)
	await page.getByRole('tab', { name: 'By folder' }).focus()

	const visited: string[] = []
	for (let step = 0; step < 20; step++) {
		await page.keyboard.press('Tab')
		const label = await page.evaluate(() => {
			const element = document.activeElement!
			const pair = element.getAttribute('data-folder-pair')
			if (pair !== null) {
				return `pair ${pair}`
			}
			const hook = ['root', 'kind', 'search', 'needs'].find((name) => element.closest(`[data-folder-${name}]`) !== null)
			return hook ?? ''
		})
		if (label !== '') {
			visited.push(label)
		}
	}
	expect(visited.slice(0, 7)).toEqual(['root', 'kind', 'search', 'needs', 'pair 501-502', 'pair 503-504', 'pair 505-506'])

	await page.locator('[data-folder-pair="501-502"]').focus()
	await page.keyboard.press('Enter')
	await expect(page.getByRole('tab', { name: 'By group' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('[data-pair-filter]')).toContainText('Photos/2020/2020-08 Gardasee')
})

// spec: DUPLICATES-004.14
test('says a failed load and loads again with Try again', async ({ page }) => {
	await page.route(PAIRS, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
	await setRoots(page, ['/Photos'])
	await page.goto(PAGE)

	await expect(page.getByText('Could not load the folder pairs.')).toBeVisible()
	await page.unroute(PAIRS)
	await page.route(PAIRS, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ANSWER) }))
	await page.getByRole('button', { name: 'Try again' }).click()

	await expect(page.locator('[data-folder-pair]')).toHaveCount(3)
})

// spec: DUPLICATES-004.14
test('shows a skeleton while the pairs load and an empty state for an empty library', async ({ page }) => {
	let release = (): void => {}
	const held = new Promise<void>((resolve) => {
		release = resolve
	})
	await page.route(PAIRS, async (route) => {
		await held
		await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pairs: [], total: 0 }) })
	})
	await setRoots(page, ['/Photos'])
	await page.goto(PAGE)

	await expect(page.locator('[data-folder-pairs-skeleton]')).toBeVisible()
	await expect(page.getByText('No folders share copies')).toHaveCount(0)
	release()

	await expect(page.getByText('No folders share copies')).toBeVisible()
	await expect(page.locator('[data-folder-pairs-skeleton]')).toHaveCount(0)
	expect(await noSidewaysScroll(page)).toBe(true)
})
