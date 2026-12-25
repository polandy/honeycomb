// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, writesSettled } from './cull.ts'
import { createFolder, flagsOf, JPEG, upload } from './files.ts'
import { press } from './touch.ts'

const NAMES = ['IMG_0001', 'IMG_0002']
const LONG_PRESS_MS = 500
const STAY_MS = 1500
const TOUCH_SCREENS = { phone: { width: 360, height: 740 }, tablet: { width: 744, height: 1133 } }

/** Culls a new folder of two photos. */
async function openFolder(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Tips ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of NAMES) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	return folder
}

/** Opens the first photo in the loupe by a tap and dismisses the guide. */
async function openLoupe(page: Page) {
	await page.getByRole('gridcell', { name: /IMG_0001/ }).tap()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).tap()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
	return loupe
}

/** Expects the bubble inside the screen, drawn on top of all else, and no sideways scroll. */
async function expectOnTop(page: Page, bubble: Locator) {
	const { box, onTop, scrolls } = await bubble.evaluate((element) => {
		const rect = element.getBoundingClientRect()
		// The bubble takes no pointer, so the hit test needs it to for a moment.
		element.style.pointerEvents = 'auto'
		const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
		element.style.pointerEvents = ''
		return { box: { left: rect.left, top: rect.top, right: rect.right - innerWidth, bottom: rect.bottom - innerHeight }, onTop: hit !== null && element.contains(hit), scrolls: document.scrollingElement!.scrollWidth > innerWidth }
	})
	expect(box.left).toBeGreaterThanOrEqual(0)
	expect(box.top).toBeGreaterThanOrEqual(0)
	expect(box.right).toBeLessThanOrEqual(0)
	expect(box.bottom).toBeLessThanOrEqual(0)
	expect({ onTop, scrolls }).toEqual({ onTop: true, scrolls: false })
}

for (const [device, viewport] of Object.entries(TOUCH_SCREENS)) {
	test.describe(`by touch on a ${device}`, () => {
		test.use({ hasTouch: true, viewport })

		// spec: APP-002.3, APP-002.12
		test('shows the name of the info button on a long press, and opens the sheet on the next tap', async ({ page }) => {
			await page.clock.install()
			await openFolder(page)
			const loupe = await openLoupe(page)
			const info = loupe.getByRole('button', { name: 'Toggle info panel' })
			const bubble = page.getByRole('tooltip')
			const before = await info.boundingBox()

			await press(page, info, LONG_PRESS_MS)
			await expect(bubble).toContainText('Info panel')
			await expectOnTop(page, bubble)
			await expect(info).toHaveAttribute('aria-pressed', 'false')
			expect(await info.boundingBox()).toEqual(before)
			await page.clock.runFor(STAY_MS)
			await expect(bubble).toBeHidden()
			await info.tap()

			await expect(info).toHaveAttribute('aria-pressed', 'true')
		})

		// spec: APP-002.10
		test('picks by one slow press on Pick', async ({ page }) => {
			await page.clock.install()
			const folder = await openFolder(page)
			const loupe = await openLoupe(page)

			await press(page, loupe.getByRole('button', { name: 'Pick', exact: true }), LONG_PRESS_MS + 200)

			await writesSettled(page)
			expect(await flagsOf(page, folder)).toEqual({ IMG_0001: 'picked', IMG_0002: 'unflagged' })
		})
	})
}
