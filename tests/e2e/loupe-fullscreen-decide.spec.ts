// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { createFolder, flagsOf, JPEG, upload } from './files.ts'
import { press } from './touch.ts'

const NAMES = ['IMG_0001', 'IMG_0002', 'IMG_0003']
/** Longer than the overlays' 2.5 s idle time (LOUPE-001.11). */
const IDLE_MS = 3000
const QUICK_TAP_MS = 80
/** Longer than the tooltip's 500 ms long-press, as a slow tap on a tablet is. */
const SLOW_TAP_MS = 700
const IPAD_LANDSCAPE = { width: 1180, height: 820 }
const IPAD_PORTRAIT = { width: 820, height: 1180 }

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await putSettings(page, BAR_SETTINGS)
})

test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** Culls a new folder, opens the loupe on the first photo by taps, enters fullscreen and lets the overlays idle. */
async function idleInFullscreen(page: Page): Promise<{ folder: string, loupe: Locator }> {
	await page.clock.install()
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Fullscreen ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of NAMES) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).tap()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).tap()
	await saved
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
	await expect(loupe.locator('[data-painted]')).toBeAttached()

	await loupe.getByRole('button', { name: 'Enter fullscreen' }).tap()
	await expect(loupe.getByRole('button', { name: 'Leave fullscreen' })).toBeAttached()
	// iPad Safari does not focus a tapped button, so nothing holds the overlays awake.
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
	// The paused clock lets no timer change the overlays while the test looks at them.
	await page.clock.pauseAt(await page.evaluate(() => performance.timeOrigin + performance.now()) + IDLE_MS)
	await expect(loupe).toHaveClass(/photo-loupe--idle/)
	return { folder, loupe }
}

/** One finger press of `ms` on the control, during which the overlays stay hidden. */
async function tapIdle(page: Page, loupe: Locator, control: Locator, ms: number) {
	await press(page, control, ms, async () => {
		expect(await loupe.getAttribute('class')).toContain('photo-loupe--idle')
	})
}

for (const [device, viewport, controls] of [['landscape', IPAD_LANDSCAPE, '.loupe-edges'], ['portrait', IPAD_PORTRAIT, '.loupe-bar']] as const) {
	test.describe(`the loupe in fullscreen on an iPad in ${device}`, () => {
		test.use({ viewport, hasTouch: true })

		for (const [speed, ms] of [['quick', QUICK_TAP_MS], ['slow', SLOW_TAP_MS]] as const) {
			// spec: LOUPE-002.34, LOUPE-001.10
			test(`rejects the photo by one ${speed} tap on Reject with the overlays idle`, async ({ page }, testInfo) => {
				const { folder, loupe } = await idleInFullscreen(page)

				await tapIdle(page, loupe, loupe.locator(controls).getByRole('button', { name: 'Reject', exact: true }), ms)

				await expect(loupe.locator('.loupe-status-line')).toHaveText('Rejected IMG_0001')
				await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
				await expect(loupe.locator('.loupe-title-row__flags')).toContainText('1 rejected')
				await expect(loupe).not.toHaveClass(/photo-loupe--idle/)
				await expect(loupe.getByRole('button', { name: 'Leave fullscreen' })).toBeAttached()
				await page.screenshot({ path: testInfo.outputPath(`loupe-fullscreen-reject-${device}.png`), animations: 'disabled' })
				await page.clock.resume()
				await writesSettled(page)
				expect(await flagsOf(page, folder)).toEqual({ IMG_0001: 'rejected', IMG_0002: 'unflagged', IMG_0003: 'unflagged' })
			})
		}
	})
}

test.describe('the loupe in fullscreen on an iPad in landscape', () => {
	test.use({ viewport: IPAD_LANDSCAPE, hasTouch: true })

	for (const [speed, ms] of [['quick', QUICK_TAP_MS], ['slow', SLOW_TAP_MS]] as const) {
		// spec: LOUPE-002.34, LOUPE-001.10
		test(`picks the photo by one ${speed} tap on Pick at the edge with the overlays idle`, async ({ page }) => {
			const { folder, loupe } = await idleInFullscreen(page)

			await tapIdle(page, loupe, loupe.locator('.loupe-edges').getByRole('button', { name: 'Pick', exact: true }), ms)

			await expect(loupe.locator('.loupe-status-line')).toHaveText('Picked IMG_0001')
			await expect(loupe.locator('.loupe-title-row__flags')).toContainText('1 picked')
			await expect(loupe).not.toHaveClass(/photo-loupe--idle/)
			await page.clock.resume()
			await writesSettled(page)
			expect(await flagsOf(page, folder)).toEqual({ IMG_0001: 'picked', IMG_0002: 'unflagged', IMG_0003: 'unflagged' })
		})
	}
})
