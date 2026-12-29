// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, tile } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

/** Whether the first element's box lies within the second's. */
async function inside(inner: Locator, outer: Locator): Promise<boolean> {
	const [a, b] = [await inner.boundingBox(), await outer.boundingBox()]
	return a !== null && b !== null && a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5
}

/** Whether the element's text shows whole: nothing clipped or cut with an ellipsis. */
function readable(element: Locator): Promise<boolean> {
	return element.evaluate((each) => each.scrollWidth <= each.clientWidth && each.scrollHeight <= each.clientHeight)
}

/** Rejects the newest upload and waits for the decision save. */
async function rejectNewest(page: Page): Promise<void> {
	await page.keyboard.press('ArrowRight')
	await page.keyboard.press('ArrowLeft')
	await expect(tile(page, 1)).toBeFocused()
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/immich/family/decisions'))
	await page.keyboard.press('x')
	expect((await saved).status()).toBe(200)
}

withoutSampleFiles()

test.describe('Immich acceptance', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeEach(async ({ page }) => {
		await resetStub()
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
		await logIn(page, ALICE)
		await page.goto('/index.php/apps/honeycomb/')
		await resetViewState(page)
	})

	test.afterEach(async ({ page }) => {
		await deleteUser(ALICE.username, page)
		await resetStub()
	})

	// spec: IMMICH-002.38
	test('folds the filter bar away and shows it again', async ({ page }) => {
		const main = await openFamily(page)
		const toggle = main.getByRole('button', { name: 'Filters', exact: true })
		const chip = main.getByRole('button', { name: 'Photos', exact: true })
		await expect(toggle).toHaveAttribute('aria-expanded', 'true')
		await expect(chip).toBeVisible()

		await toggle.click()
		await expect(toggle).toHaveAttribute('aria-expanded', 'false')
		await expect(chip).toBeHidden()

		await toggle.click()
		await expect(toggle).toHaveAttribute('aria-expanded', 'true')
		await expect(chip).toBeVisible()
	})

	// spec: IMMICH-004.36
	test('shows the footer of Write to Immich whole on a tablet width', async ({ page }) => {
		await openFamily(page)
		await page.setViewportSize({ width: 1000, height: 800 })
		await rejectNewest(page)
		await page.getByRole('button', { name: 'Write to Immich' }).click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })
		const write = dialog.getByRole('button', { name: 'Write 1 change' })
		const cancel = dialog.getByRole('button', { name: 'Cancel' })
		await expect(write).toBeVisible()

		expect(await readable(write)).toBe(true)
		expect(await readable(cancel)).toBe(true)
		await expect(write).toHaveText('Write 1 change')
		await expect(cancel).toHaveText('Cancel')
		const hint = dialog.locator('.immich-write__hint')
		expect(await readable(hint)).toBe(true)
		expect(await inside(write, dialog)).toBe(true)
		expect(await inside(cancel, dialog)).toBe(true)
		const [h, w] = [await hint.boundingBox(), await write.boundingBox()]
		expect(h!.y + h!.height).toBeLessThanOrEqual(w!.y)
	})

	// spec: IMMICH-004.35
	test('drops a rejected photo from the overview once it is written to the Immich trash', async ({ page }) => {
		await openFamily(page)
		await rejectNewest(page)
		await page.getByRole('button', { name: 'Write to Immich' }).click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })
		await expect(dialog.getByRole('radio', { name: 'Move to Immich trash' })).toBeChecked()
		await dialog.getByRole('button', { name: 'Write 1 change' }).click()
		await expect(dialog).toContainText('Written: 1')
		await dialog.getByRole('button').filter({ hasText: 'Close' }).click()

		await expect(tile(page, 1)).toHaveCount(0)
		await expect(tile(page, 2)).toBeVisible()
	})

	// spec: IMMICH-001.30
	test('stays on the Immich source after a reload', async ({ page }) => {
		const main = await openFamily(page)

		await page.reload()

		await expect(main).toContainText('3,660 of 3,660 photos')
		await expect(tile(page, 1)).toBeVisible()
	})
})
