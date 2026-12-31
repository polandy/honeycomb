// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { buttonPlaces, faults, openLast, PHONE_MAX, setInfo, withHeaderPhotos } from './loupe-header.ts'

const SIDECARS = '**/apps/honeycomb/api/v1/sidecars'

withHeaderPhotos()

function widthOf(part: Locator): Promise<number> {
	return part.evaluate((element) => element.getBoundingClientRect().width)
}

/** What a decision must leave where it is: every button of the row, the row's place against the panel, and the panel's scroll. */
async function layoutOf(loupe: Locator): Promise<unknown> {
	await faults(loupe)
	return {
		buttons: await buttonPlaces(loupe.locator('header.loupe-title-row')),
		overPanel: await loupe.page().locator('.photo-loupe[data-row-over-panel]').count(),
		scroll: await loupe.getByRole('complementary', { name: 'Photo info' }).evaluate((panel) => panel.scrollTop),
	}
}

/** Windows whose row is close to giving way, beside the info panel and over it, and a phone; one a test, as each decision waits about two seconds for its write. */
const SAVING = [
	{ touch: true, sizes: [[1440, 900], [915, 800], [907, 800], [844, 390], [667, 375], [600, 350], [412, 915]] },
	{ touch: false, sizes: [[880, 800]] },
] as const
const DECISIONS = ['p', 'u', '3', '0']

for (const [touch, width, height] of SAVING.flatMap(({ touch, sizes }) => sizes.map(([width, height]) => [touch, width, height] as const))) {
	test.describe(`while a decision is saved ${touch ? 'on touch' : 'with a mouse'} at ${width} x ${height}`, () => {
		test.use({ viewport: { width, height }, hasTouch: touch })

		// spec: LOUPE-001.51
		test('moves no button and leaves the info panel scrolled to its end', async ({ page }) => {
			let release = () => {}
			let held = Promise.resolve()
			await page.route(SIDECARS, async (route) => {
				if (route.request().method() === 'PUT') {
					await held
				}
				await route.continue()
			})
			const loupe = await openLast(page, 'Cull', touch)
			const row = loupe.locator('header.loupe-title-row')
			const ring = row.getByRole('img', { name: 'Not saved yet' })
			const state = row.locator('.save-state')
			await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
			await setInfo(loupe, true)
			await faults(loupe)
			await loupe.getByRole('complementary', { name: 'Photo info' }).evaluate((panel) => panel.scrollTo(0, panel.scrollHeight))
			const before = await layoutOf(loupe)
			const room = width > PHONE_MAX ? await widthOf(row.locator('.loupe-title-row__unsaved-room')) : null
			for (const key of DECISIONS) {
				held = new Promise<void>((resolve) => (release = resolve))
				const sent = page.waitForRequest((request) => request.url().endsWith(SIDECARS.slice(2)) && request.method() === 'PUT')
				await page.keyboard.press(key)
				await expect(ring).toBeVisible()
				if (room !== null) {
					expect.soft(await widthOf(ring), key).toBe(room)
				}
				expect.soft(await layoutOf(loupe), `${key}, waiting`).toEqual(before)
				await sent
				await expect(ring).toBeHidden()
				await expect(state).not.toHaveAttribute('data-settled', 'true')
				expect.soft(await layoutOf(loupe), `${key}, saving`).toEqual(before)
				release()
				await expect(state).toHaveAttribute('data-settled', 'true')
				expect.soft(await layoutOf(loupe), `${key}, saved`).toEqual(before)
			}
		})
	})
}
