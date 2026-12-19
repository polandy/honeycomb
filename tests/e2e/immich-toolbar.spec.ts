// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, tile } from './immich-grid.ts'
import { logIn, occ, trackRequests } from './server.ts'

const SIZES = {
	phone: { width: 390, height: 844 },
	tablet: { width: 1024, height: 1366 },
	desktop: { width: 1440, height: 900 },
}

/** The vertical centres of the toolbar's visible controls, one per row: centres within 6 px share a row. */
async function rows(toolbar: Locator): Promise<number[]> {
	const centres = await toolbar.locator('button:visible, .immich-toolbar__count:visible').evaluateAll((elements) => elements.map((element) => {
		const box = element.getBoundingClientRect()
		return Math.round(box.top + box.height / 2)
	}))
	return centres.sort((a, b) => a - b).reduce<number[]>((found, centre) => centre - (found.at(-1) ?? -100) > 6 ? [...found, centre] : found, [])
}

/** The Immich screen's toolbar. */
function toolbarOf(page: Page): Locator {
	return page.locator('.grid-toolbar')
}

test.describe('Immich toolbar in one row', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	let drainRequests = async (): Promise<void> => {}

	test.beforeEach(async ({ page }) => {
		drainRequests = trackRequests(page)
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(async () => {
		await drainRequests()
		occ(['user:delete', ALICE.username])
	})

	// spec: IMMICH-002.39
	test('keeps the toolbar in one row at 1440 px with the long count, and at 1024 px, where the navigation leaves 700 px, with the short one', async ({ page }) => {
		await openFamily(page)
		const toolbar = toolbarOf(page)
		const write = toolbar.getByRole('button', { name: 'Write to Immich' })
		await page.setViewportSize(SIZES.desktop)
		await expect.poll(() => rows(toolbar)).toHaveLength(1)
		await expect(toolbar.locator('.immich-toolbar__count--long')).toHaveText('3,660 of 3,660 photos · 0 decided')
		await expect(toolbar.locator('.immich-toolbar__count--short')).toBeHidden()
		await expect(write).toContainText('Write to Immich')
		await page.screenshot({ path: test.info().outputPath('immich-toolbar-1440.png') })
		await page.setViewportSize(SIZES.tablet)
		await expect.poll(() => rows(toolbar)).toHaveLength(1)
		await expect(toolbar.locator('.immich-toolbar__count--short')).toHaveText('3,660 of 3,660 · 0 decided')
		await expect(write.getByText('Write to Immich')).toBeHidden()
		await page.screenshot({ path: test.info().outputPath('immich-toolbar-1024.png') })
	})

	// spec: IMMICH-002.39
	test('shortens the count and folds Write to Immich to its icon below 900 px, keeping one row down to 600 px', async ({ page }) => {
		await openFamily(page)
		await page.setViewportSize({ width: 800, height: 900 })
		const toolbar = toolbarOf(page)
		await expect(toolbar.locator('.immich-toolbar__count--short')).toHaveText('3,660 of 3,660 · 0 decided')
		await expect(toolbar.locator('.immich-toolbar__count--long')).toBeHidden()
		const write = toolbar.getByRole('button', { name: 'Write to Immich' })
		await expect(write).toBeVisible()
		await expect(write.getByText('Write to Immich')).toBeHidden()
		await expect.poll(() => rows(toolbar)).toHaveLength(1)
	})

	// spec: IMMICH-002.39, IMMICH-004.27
	test('disables Write to Immich at 0 pending and shows the pending count as a badge once a decision is made', async ({ page }) => {
		await openFamily(page)
		await page.setViewportSize(SIZES.tablet)
		const write = toolbarOf(page).getByRole('button', { name: 'Write to Immich' })
		await expect(write).toBeDisabled()
		await expect(write.locator('.grid-toolbar__badge')).toHaveCount(0)
		const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/immich/family/decisions'))
		await tile(page, 1).focus()
		await page.keyboard.press('x')
		expect((await saved).status()).toBe(200)
		await expect(write).toBeEnabled()
		await expect(write.locator('.grid-toolbar__badge--pressed')).toHaveText('1')
		await expect(write).toHaveAccessibleName('Write to Immich: 1')
	})

	// spec: IMMICH-002.38
	test('folds the filter bar with the funnel button, which names its state and the key', async ({ page }) => {
		await openFamily(page)
		await page.setViewportSize(SIZES.tablet)
		const filter = toolbarOf(page).getByRole('button', { name: 'Filters', exact: true })
		await expect(filter).toHaveAttribute('aria-expanded', 'true')
		await expect(filter).toHaveAttribute('aria-pressed', 'true')
		await filter.click()
		await expect(filter).toHaveAttribute('aria-expanded', 'false')
		await expect(filter).toHaveAttribute('aria-pressed', 'false')
	})
})

/** One phone, tablet or desktop run of the one-row check: the toolbar width, the pointer and the theme. */
/** Hides the button, as a connection without *Write to Immich* would not render it. */
const WITHOUT_WRITE = '.grid-toolbar__actions button[aria-label^="Write to Immich"] { display: none !important; }'

const MATRIX = [
	{ width: 360, height: 740, write: true, compact: true },
	{ width: 360, height: 740, write: false },
	{ width: 412, height: 915, write: true },
	{ width: 820, height: 1180, write: true },
	{ width: 1440, height: 900, write: true },
]

for (const scheme of ['dark', 'light'] as const) {
	for (const { width, height, write, compact } of MATRIX) {
		const touch = width < 1000
		const name = `${width} px, ${write ? 'with' : 'without'} Write to Immich, ${scheme}, ${touch ? 'touch' : 'mouse'}`
		test.describe(`Immich toolbar at ${name}`, () => {
			test.use({ storageState: { cookies: [], origins: [] }, hasTouch: touch, colorScheme: scheme })

			let drainRequests = async (): Promise<void> => {}

			test.beforeEach(async ({ page }) => {
				drainRequests = trackRequests(page)
				occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
				await logIn(page, ALICE)
				await page.goto('/index.php/apps/honeycomb/')
				await resetViewState(page)
			})

			test.afterEach(async () => {
				await drainRequests()
				occ(['user:delete', ALICE.username])
			})

			// spec: IMMICH-002.39
			test('holds one header row without overflow, names the chips with their counts and keeps the count in the filter bar', async ({ page }) => {
				await openFamily(page)
				if (!write) {
					await page.addStyleTag({ content: WITHOUT_WRITE })
				}
				await page.setViewportSize({ width, height })
				const toolbar = toolbarOf(page)
				await expect.poll(() => rows(toolbar)).toHaveLength(1)
				await page.screenshot({ path: test.info().outputPath(`immich-toolbar-${width}-${write ? 'write' : 'nowrite'}-${scheme}.png`) })
				const overflow = await page.evaluate(() => {
					const bar = document.querySelector('.grid-toolbar')!
					return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, toolbar: bar.scrollWidth - bar.clientWidth }
				})
				expect(overflow).toEqual({ page: 0, toolbar: 0 })
				const chips = toolbar.locator('.flag-filter__chip')
				await expect(chips).toHaveCount(3)
				for (const [index, flag] of ['Picked', 'Unflagged', 'Rejected'].entries()) {
					await expect(chips.nth(index)).toHaveAccessibleName(new RegExp(`^${flag} [\\d,]+$`))
				}
				const counts = toolbar.locator('.flag-filter__count')
				if (width < 600) {
					await expect(counts.first()).toBeVisible({ visible: !compact })
					await expect(toolbar.locator('.immich-toolbar__count:visible')).toHaveCount(0)
					await expect(page.locator('.filter-bar__summary')).toHaveText('3,660 of 3,660 photos · 0 decided')
					await expect(page.locator('.filter-bar__summary b')).toHaveText('3,660')
				} else {
					await expect(counts.first()).toBeVisible()
					await expect(toolbar.locator('.immich-toolbar__count:visible')).toHaveCount(1)
					await expect(page.locator('.filter-bar__summary')).toBeHidden()
				}
				if (touch) {
					const small = await toolbar.locator('button:visible').evaluateAll((buttons) => buttons.map((button) => {
						const box = button.getBoundingClientRect()
						return { name: button.getAttribute('aria-label'), width: box.width, height: box.height }
					}).filter(({ width: w, height: h }) => Math.min(w, h) < 44))
					expect(small).toEqual([])
				}
			})
		})
	}
}

test.describe('Immich toolbar chips that do not fit', () => {
	test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true })

	let drainRequests = async (): Promise<void> => {}

	test.beforeEach(async ({ page }) => {
		drainRequests = trackRequests(page)
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(async () => {
		await drainRequests()
		occ(['user:delete', ALICE.username])
	})

	// spec: IMMICH-002.39
	test('show icons only at 360 px when a large font leaves no room, the counts staying in name and title', async ({ page }) => {
		await openFamily(page)
		await page.addStyleTag({ content: WITHOUT_WRITE })
		await page.setViewportSize({ width: 360, height: 740 })
		const toolbar = toolbarOf(page)
		const unflagged = toolbar.locator('.flag-filter__chip').nth(1)
		await expect(unflagged.locator('.flag-filter__count')).toBeVisible()
		await page.addStyleTag({ content: '.flag-filter__count { font-size: 30px !important; }' })
		await page.setViewportSize({ width: 361, height: 740 })
		await expect(unflagged.locator('.flag-filter__count')).toBeHidden()
		await expect(unflagged).toHaveAccessibleName('Unflagged 3,660')
		await expect(unflagged).toHaveAttribute('title', 'Unflagged 3,660')
		expect(await rows(toolbar)).toHaveLength(1)
	})
})
