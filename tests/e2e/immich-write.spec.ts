// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { resetViewState } from './cull.ts'
import { ALICE, openFamily, tile } from './immich-grid.ts'
import { resetStub } from './immich-stub.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

/** Presses the key on the focused tile and waits for the decision save it sends. */
async function decide(page: Page, key: string): Promise<void> {
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/immich/family/decisions'))
	await page.keyboard.press(key)
	expect((await saved).status()).toBe(200)
}

/** Whether the two elements' boxes overlap. */
async function overlap(first: Locator, second: Locator): Promise<boolean> {
	const [a, b] = [await first.boundingBox(), await second.boundingBox()]
	return a === null || b === null || (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height)
}

/** Whether the first element's box lies within the second's. */
async function inside(inner: Locator, outer: Locator): Promise<boolean> {
	const [a, b] = [await inner.boundingBox(), await outer.boundingBox()]
	return a !== null && b !== null && a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
}

withoutSampleFiles()

test.describe('Write to Immich', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	// A new Alice per test starts with no decision and nothing written.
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

	// spec: IMMICH-004.1, IMMICH-004.25, IMMICH-004.26, IMMICH-004.27, IMMICH-004.28
	test('counts the pending decisions on the button, checks, plans with the thumbnail strips and writes them, then offers nothing more to write', async ({ page }) => {
		await openFamily(page)
		const button = page.getByRole('button', { name: 'Write to Immich' })
		const pending = button.locator('.grid-toolbar__badge')
		await expect(button).toBeDisabled()
		await expect(pending).toHaveCount(0)
		await page.keyboard.press('ArrowRight')
		await expect(tile(page, 2)).toBeFocused()
		await decide(page, 'x')
		await decide(page, 'x')
		await expect(tile(page, 4)).toBeFocused()
		await decide(page, 'x')
		await expect(tile(page, 5)).toBeFocused()
		await decide(page, 'p')
		await page.keyboard.press('ArrowRight')
		await expect(tile(page, 6)).toBeFocused()
		await decide(page, '3')
		await expect(pending).toHaveText('5')
		await expect(pending).toBeVisible()
		expect(await overlap(pending, button.locator('.immich-toolbar__write-label'))).toBe(false)
		expect(await inside(pending, button)).toBe(true)

		await button.click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })
		for (const shown of ['5 photos change.', '3 rejected', '1 picked', 'They become favourites in Immich.', '1 rating', '1 to check before writing', 'Top of a stack of 3.']) {
			await expect(dialog).toContainText(shown)
		}
		const thumbnail = dialog.locator('.immich-write-plan__thumbnail')
		await expect(thumbnail).toHaveJSProperty('complete', true)
		expect(await thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
		const strips = dialog.locator('.immich-write-strip')
		await expect(strips).toHaveCount(2)
		await expect(strips.nth(0).locator('img')).toHaveCount(3)
		await expect(strips.nth(1).locator('img')).toHaveCount(1)
		for (const image of await dialog.locator('.immich-write-strip img').all()) {
			await expect(image).toHaveJSProperty('complete', true)
			expect(await image.evaluate((each: HTMLImageElement) => each.naturalWidth)).toBeGreaterThan(0)
			expect(await inside(image, dialog)).toBe(true)
		}
		expect(await overlap(strips.nth(0), dialog.getByRole('heading', { name: '1 picked' }))).toBe(false)
		const cancel = dialog.getByRole('button', { name: 'Cancel' })
		const write = dialog.getByRole('button', { name: 'Write 5 changes' })
		expect(await overlap(cancel, write)).toBe(false)
		expect(await overlap(dialog.getByRole('radio', { name: 'Move to Immich trash' }), dialog.getByRole('radio', { name: 'Archive' }))).toBe(false)
		await expect(dialog.getByRole('radio', { name: 'Move to Immich trash' })).toBeChecked()
		await expect(dialog.getByRole('radio', { name: 'Move to Immich trash' })).toBeEnabled()

		await write.click()
		await expect(dialog).toContainText('Written: 5')
		await expect(dialog).not.toContainText('Failed')
		await dialog.getByRole('button').filter({ hasText: 'Close' }).click()
		await expect(dialog).toBeHidden()
		await expect(button).toBeDisabled()
		await expect(pending).toHaveCount(0)
	})

	// spec: IMMICH-004.12
	test('disables the trash choice for a key without asset.delete and archives the reject', async ({ page }) => {
		await page.route('**/api/v1/immich/family/write/check', async (route) => {
			const checked = await route.fetch()
			await route.fulfill({ response: checked, json: { ...await checked.json() as object, canDelete: false } })
		})
		await openFamily(page)
		await page.keyboard.press('ArrowRight')
		await page.keyboard.press('ArrowLeft')
		await expect(tile(page, 1)).toBeFocused()
		await decide(page, 'x')
		await page.getByRole('button', { name: 'Write to Immich' }).click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })

		await expect(dialog.getByRole('radio', { name: 'Move to Immich trash' })).toBeDisabled()
		await expect(dialog.getByRole('radio', { name: 'Archive' })).toBeChecked()
		await expect(dialog).toContainText('Your API key lacks asset.delete')
		const sent = page.waitForRequest((request) => request.url().endsWith('/api/v1/immich/family/write'))
		await dialog.getByRole('button', { name: 'Write 1 change' }).click()
		expect((await sent).postDataJSON()).toEqual({ assets: [expect.objectContaining({ archived: true })] })
		expect(JSON.stringify((await sent).postDataJSON())).not.toContain('trash')
		await expect(dialog).toContainText('Written: 1')
	})

	// spec: IMMICH-004.29
	test('keeps the rating Immich changed since the decision, shows it on the tile and after a reload, and offers nothing more to write', async ({ page }) => {
		await openFamily(page)
		for (let step = 1; step < 7; step++) {
			await page.keyboard.press('ArrowRight')
		}
		await expect(tile(page, 7)).toBeFocused()
		await decide(page, '4')
		await expect(tile(page, 7)).toHaveAccessibleName(/4 stars/)
		const button = page.getByRole('button', { name: 'Write to Immich' })

		await button.click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })
		await dialog.getByText('Keep Immich’s').click()
		await dialog.getByRole('button', { name: 'Write 1 change' }).click()
		await expect(dialog).toContainText('Written: 1')
		await dialog.getByRole('button').filter({ hasText: 'Close' }).click()
		await expect(dialog).toBeHidden()
		await expect(tile(page, 7)).toHaveAccessibleName(/2 stars/)
		await expect(button).toBeDisabled()

		await page.reload()
		await page.getByRole('button', { name: 'Immich', exact: true }).click()
		await expect(tile(page, 7)).toHaveAccessibleName(/2 stars/)
		await expect(button).toBeDisabled()
	})
	// spec: IMMICH-004.32
	test('marks a decision not written to Immich at the tile\'s top right until the write, and after a reload judges it by what was written', async ({ page }) => {
		await openFamily(page)
		await page.keyboard.press('ArrowRight')
		await page.keyboard.press('ArrowLeft')
		const first = tile(page, 1)
		await expect(first).toBeFocused()
		const mark = first.locator('.photo-tile__mark')
		await expect(mark).toHaveCount(0)
		await decide(page, 'p')
		await expect(mark).toHaveText('●')
		await expect(first).toHaveAccessibleName(/Not written to Immich yet/)
		const [box, corner] = [await first.boundingBox(), await mark.boundingBox()]
		expect(corner!.x).toBeGreaterThan(box!.x + box!.width / 2)
		expect(corner!.y).toBeLessThan(box!.y + box!.height / 2)
		expect(await inside(mark, first)).toBe(true)
		await expect(tile(page, 2).locator('.photo-tile__mark')).toHaveCount(0)

		await page.getByRole('button', { name: 'Write to Immich' }).click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })
		await dialog.getByRole('button', { name: 'Write 1 change' }).click()
		await expect(dialog).toContainText('Written: 1')
		await expect(mark).toHaveCount(0)
		await dialog.getByRole('button').filter({ hasText: 'Close' }).click()

		await page.reload()
		await page.getByRole('button', { name: 'Immich', exact: true }).click()
		await expect(first).toBeVisible()
		await expect(mark).toHaveCount(0)
		await page.keyboard.press('ArrowRight')
		await page.keyboard.press('ArrowLeft')
		await expect(first).toBeFocused()
		await decide(page, '3')
		await expect(mark).toHaveText('●')
		await decide(page, '0')
		await expect(mark).toHaveCount(0)
	})

	// spec: IMMICH-004.31
	test('names why each asset failed beside its thumbnail, a failed request as Immich not answering', async ({ page }) => {
		await page.route('**/api/v1/immich/family/write', (route) => route.abort())
		await openFamily(page)
		await page.keyboard.press('ArrowRight')
		await page.keyboard.press('ArrowLeft')
		await expect(tile(page, 1)).toBeFocused()
		await decide(page, 'p')
		await page.getByRole('button', { name: 'Write to Immich' }).click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })

		await dialog.getByRole('button', { name: 'Write 1 change' }).click()

		await expect(dialog).toContainText('Failed: 1')
		const failed = dialog.locator('.immich-write__failed li')
		await expect(failed).toHaveCount(1)
		await expect(failed).toHaveText('Immich did not answer. It keeps its decision in honeycomb and is offered again next time.')
		const thumbnail = failed.locator('img')
		await expect(thumbnail).toHaveJSProperty('complete', true)
		expect(await thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
		await expect(tile(page, 1).locator('.photo-tile__mark')).toHaveText('●')
	})
	// spec: IMMICH-004.33
	test('takes a write to the Immich trash back from its toast: restores the picture, shows it unflagged and offers nothing more to write', async ({ page }) => {
		await openFamily(page)
		await page.keyboard.press('ArrowRight')
		await page.keyboard.press('ArrowLeft')
		await expect(tile(page, 1)).toBeFocused()
		await decide(page, 'x')
		await expect(tile(page, 1)).toBeHidden()
		const button = page.getByRole('button', { name: 'Write to Immich' })
		await button.click()
		const dialog = page.getByRole('dialog', { name: 'Write to Immich' })
		await dialog.getByRole('button', { name: 'Write 1 change' }).click()
		await expect(dialog).toContainText('Written: 1')
		await dialog.getByRole('button').filter({ hasText: 'Close' }).click()
		await expect(dialog).toBeHidden()

		const restore = page.waitForRequest((request) => request.url().endsWith('/api/v1/immich/family/write'))
		await page.getByRole('status').filter({ hasText: 'Moved 1 photo to the Immich trash' }).getByRole('button', { name: 'Undo' }).click()
		expect((await restore).postDataJSON()).toEqual({ assets: [expect.objectContaining({ restore: true, unflag: true })] })
		await expect(page.getByRole('status').filter({ hasText: 'Restored 1 photo from the Immich trash' })).toBeVisible()
		await expect(tile(page, 1)).toBeVisible()
		await expect(tile(page, 1)).not.toHaveAccessibleName(/Rejected/)
		await expect(tile(page, 1).locator('.photo-tile__mark')).toHaveCount(0)
		await expect(button).toBeDisabled()

		await page.reload()
		await page.getByRole('button', { name: 'Immich', exact: true }).click()
		await expect(tile(page, 1)).toBeVisible()
		await expect(tile(page, 1)).not.toHaveAccessibleName(/Rejected/)
		await expect(button).toBeDisabled()
	})
})
