// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const PHONE = { width: 412, height: 915 }
const DESKTOP = { width: 1440, height: 900 }
const NAMES = ['IMG_0001', 'IMG_0002', 'IMG_0003', 'IMG_0004', 'IMG_0005']

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** Culls a new folder of five photos and opens the loupe on the first, its guide dismissed. */
async function openFive(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Bar ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of NAMES) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await shows(loupe, 'IMG_0001')
	return loupe
}

/** Waits until the loupe shows the photo, painted, so Reject acts on it (LOUPE-002.28). */
async function shows(loupe: Locator, name: string) {
	await expect(loupe.getByRole('heading', { name })).toBeAttached()
	await expect(loupe.locator('.loupe-bar[data-painted]')).toBeAttached()
}

/** The boxes of Undo, Reject, Next and Pick, which no action may move or resize. */
async function boxes(loupe: Locator) {
	const bar = loupe.locator('.loupe-bar')
	return Promise.all([
		bar.getByRole('button', { name: 'Undo' }).boundingBox(),
		bar.getByRole('button', { name: 'Reject' }).boundingBox(),
		bar.getByRole('button', { name: 'Next' }).boundingBox(),
		loupe.locator('button.pick-toggle').boundingBox(),
	])
}

for (const [size, viewport, touch] of [['phone', PHONE, true], ['desktop', DESKTOP, false]] as const) {
	test.describe(`the loupe bar on a ${size}`, () => {
		test.use({ viewport, hasTouch: touch })

		// spec: LOUPE-002.21, LOUPE-002.24, LOUPE-002.25, LOUPE-002.26, LOUPE-002.27
		test(`keeps Undo, Reject, Next and Pick in place through a reject-heavy run by ${touch ? 'tap' : 'mouse'}`, async ({ page }) => {
			const loupe = await openFive(page)
			const press = (locator: Locator) => (touch ? locator.tap() : locator.click())
			const bar = loupe.locator('.loupe-bar')
			const status = loupe.locator('.loupe-status-line')
			const before = await boxes(loupe)
			for (const box of before) {
				expect(box!.height).toBeGreaterThanOrEqual(44)
			}
			expect(before[1]!.width).toBe(before[2]!.width)
			await expect(bar.getByRole('button', { name: 'Undo' })).toBeDisabled()
			await expect(loupe.locator('.toast, .undo-toast')).toHaveCount(0)

			await press(bar.getByRole('button', { name: 'Reject' }))
			await shows(loupe, 'IMG_0002')
			await expect(status).toHaveText('Rejected IMG_0001')
			expect(await boxes(loupe)).toEqual(before)

			await press(bar.getByRole('button', { name: 'Next' }))
			await shows(loupe, 'IMG_0003')
			expect(await boxes(loupe)).toEqual(before)

			await press(bar.getByRole('button', { name: 'Reject' }))
			await shows(loupe, 'IMG_0004')
			expect(await boxes(loupe)).toEqual(before)

			await press(bar.getByRole('button', { name: 'Undo' }))
			await shows(loupe, 'IMG_0003')
			await expect(status).toHaveText('Undid: Rejected IMG_0003')
			expect(await boxes(loupe)).toEqual(before)

			await press(loupe.locator('button.pick-toggle'))
			await shows(loupe, 'IMG_0004')
			await expect(status).toHaveText('Picked IMG_0003')
			expect(await boxes(loupe)).toEqual(before)
			await writesSettled(page)
		})
	})
}

test.describe('the loupe bar by keyboard', () => {
	test.use({ viewport: DESKTOP })

	// spec: LOUPE-002.21, LOUPE-002.27, LOUPE-002.28
	test('keeps the controls in place through X, Right Arrow and P, and shows the keys X and →', async ({ page }) => {
		const loupe = await openFive(page)
		const bar = loupe.locator('.loupe-bar')
		await expect(bar.getByRole('button', { name: 'Reject' })).toContainText('X')
		await expect(bar.getByRole('button', { name: 'Next' })).toContainText('→')
		const before = await boxes(loupe)

		for (const [key, next] of [['x', 'IMG_0002'], ['x', 'IMG_0003'], ['ArrowRight', 'IMG_0004'], ['x', 'IMG_0005']] as const) {
			await page.keyboard.press(key)
			await shows(loupe, next)
			expect(await boxes(loupe)).toEqual(before)
		}
		await page.keyboard.press('p')
		await expect(loupe.locator('button.pick-toggle')).toHaveAttribute('aria-pressed', 'true')
		await expect(loupe.locator('.loupe-status-line')).toHaveText('Picked IMG_0005')
		expect(await boxes(loupe)).toEqual(before)
		await writesSettled(page)
	})
})
