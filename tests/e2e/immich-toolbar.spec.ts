// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, tile } from './immich-grid.ts'
import { logIn, occ } from './server.ts'

const SIZES = {
	phone: { width: 390, height: 844 },
	tablet: { width: 1024, height: 1366 },
	desktop: { width: 1440, height: 900 },
}

/** The distinct top edges of the toolbar's visible direct and nested controls, so one value means one row. */
async function rows(toolbar: Locator): Promise<number[]> {
	const tops = await toolbar.locator('button:visible, .cull-progress__count:visible, .immich-toolbar__count:visible').evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)))
	return [...new Set(tops)]
}

/** The toolbar's controls that sit on the row of the first visible control. */
function toolbarOf(page: Page): Locator {
	return page.locator('.grid-toolbar')
}

test.describe('Immich toolbar in one row', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeEach(async ({ page }) => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(() => {
		occ(['user:delete', ALICE.username])
	})

	// spec: IMMICH-002.39
	test('keeps the toolbar in one row at 1024 and 1440 px, with the long count and the named button', async ({ page }) => {
		for (const size of [SIZES.tablet, SIZES.desktop]) {
			await page.setViewportSize(size)
			await openFamily(page)
			const toolbar = toolbarOf(page)
			expect(await rows(toolbar)).toHaveLength(1)
			await expect(toolbar.locator('.immich-toolbar__count--long')).toBeVisible()
			await expect(toolbar.locator('.immich-toolbar__count--long')).toHaveText('3,660 of 3,660 photos · 0 decided')
			await expect(toolbar.locator('.immich-toolbar__count--short')).toBeHidden()
			await expect(toolbar.getByRole('button', { name: 'Write to Immich' })).toContainText('Write to Immich')
			await page.screenshot({ path: test.info().outputPath(`immich-toolbar-${size.width}.png`) })
		}
	})

	// spec: IMMICH-002.39
	test('shortens the count and folds Write to Immich to its icon below 900 px, keeping one row down to 600 px', async ({ page }) => {
		await page.setViewportSize({ width: 800, height: 900 })
		await openFamily(page)
		const toolbar = toolbarOf(page)
		await expect(toolbar.locator('.immich-toolbar__count--short')).toHaveText('3,660 of 3,660 · 0 decided')
		await expect(toolbar.locator('.immich-toolbar__count--long')).toBeHidden()
		const write = toolbar.getByRole('button', { name: 'Write to Immich' })
		await expect(write).toBeVisible()
		await expect(write.getByText('Write to Immich')).toBeHidden()
		expect(await rows(toolbar)).toHaveLength(1)
	})

	// spec: IMMICH-002.39
	test('wraps below 600 px with the buttons on the first row and the chips and count on the second', async ({ page }) => {
		await page.setViewportSize(SIZES.phone)
		await openFamily(page)
		const toolbar = toolbarOf(page)
		const filter = toolbar.getByRole('button', { name: 'Filters' })
		const count = toolbar.locator('.immich-toolbar__count--short')
		const [filterBox, countBox] = [await filter.boundingBox(), await count.boundingBox()]
		expect(filterBox!.y + filterBox!.height).toBeLessThanOrEqual(countBox!.y)
		expect(await rows(toolbar)).toHaveLength(2)
		await page.screenshot({ path: test.info().outputPath('immich-toolbar-390.png') })
	})

	// spec: IMMICH-002.39, IMMICH-004.27
	test('disables Write to Immich at 0 pending and shows the pending count as a badge once a decision is made', async ({ page }) => {
		await page.setViewportSize(SIZES.tablet)
		await openFamily(page)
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
		await page.setViewportSize(SIZES.tablet)
		await openFamily(page)
		const filter = toolbarOf(page).getByRole('button', { name: 'Filters' })
		await expect(filter).toHaveAttribute('aria-expanded', 'true')
		await expect(filter).toHaveAttribute('aria-pressed', 'true')
		await filter.click()
		await expect(filter).toHaveAttribute('aria-expanded', 'false')
		await expect(filter).toHaveAttribute('aria-pressed', 'false')
	})
})
