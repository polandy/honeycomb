// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { BUNDLE_IDLE_MS } from '../../src/logic/picture-bundle.ts'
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

/** Windows whose row is close to giving way, beside the info panel and over it, and a phone. */
const SAVING = [
	{ touch: true, sizes: [[1440, 900], [915, 800], [907, 800], [844, 390], [667, 375], [600, 350], [412, 915]] },
	{ touch: false, sizes: [[2560, 1440], [880, 800]] },
] as const
/** The keys of one test and the key that takes each back; a pair a test keeps it well within its time. */
const DECISIONS = [['p', 'u'], ['3', '0']] as const
/** The width of a row with room for the word of the save state in any font, beside the info panel. */
const WORD_WIDTH = 2560

for (const [touch, width, height] of SAVING.flatMap(({ touch, sizes }) => sizes.map(([width, height]) => [touch, width, height] as const))) {
	test.describe(`while a decision is saved ${touch ? 'on touch' : 'with a mouse'} at ${width} x ${height}`, () => {
		test.use({ viewport: { width, height }, hasTouch: touch })

		for (const keys of DECISIONS) {
			// spec: LOUPE-001.51, XMP-008.22
			test(`moves no button on ${keys.join(' and ')} and leaves the info panel scrolled to its end`, async ({ page }) => {
				let release = () => {}
				let held = Promise.resolve()
				await page.route(SIDECARS, async (route) => {
					if (route.request().method() === 'PUT') {
						await held
					}
					await route.continue()
				})
				// The clock runs as usual; each decision skips the app's pause before its write.
				await page.clock.install()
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
				const word = state.locator('.save-state__text')
				if (width === WORD_WIDTH) {
					await expect(word).toHaveCSS('position', 'static')
				}
				const stateWidth = await widthOf(state)
				for (const key of keys) {
					held = new Promise<void>((resolve) => (release = resolve))
					const sent = page.waitForRequest((request) => request.url().endsWith(SIDECARS.slice(2)) && request.method() === 'PUT')
					await page.keyboard.press(key)
					await expect(ring).toBeVisible()
					if (room !== null) {
						expect.soft(await widthOf(ring), key).toBe(room)
					}
					expect.soft(await layoutOf(loupe), `${key}, waiting`).toEqual(before)
					await page.clock.fastForward(BUNDLE_IDLE_MS)
					await sent
					await expect(ring).toBeHidden()
					await expect(state).not.toHaveAttribute('data-settled', 'true')
					if (room !== null) {
						expect.soft(await widthOf(state), `${key}, saving`).toBe(stateWidth)
					}
					expect.soft(await layoutOf(loupe), `${key}, saving`).toEqual(before)
					release()
					await expect(state).toHaveAttribute('data-settled', 'true')
					expect.soft(await layoutOf(loupe), `${key}, saved`).toEqual(before)
				}
			})
		}
	})
}

/** Flags one decision short of another digit, and a window beside the open info panel that shows the counts as icons or in words. */
const DIGITS = [
	{ count: 'the picked count', flags: { rejected: 498, picked: 999 }, touch: true, width: 1440, height: 900, words: false, before: '999 picked', after: '1,000 picked' },
	{ count: 'the picked count', flags: { rejected: 498, picked: 999 }, touch: false, width: 2560, height: 1440, words: true, before: '999 picked', after: '1,000 picked' },
	{ count: 'the picked count', flags: { rejected: 1398, picked: 99 }, touch: true, width: 1439, height: 800, words: false, before: '99 picked', after: '100 picked' },
	{ count: 'the decided count', flags: { rejected: 498, picked: 501 }, touch: false, width: 2560, height: 1440, words: true, before: '999/1,500', after: '1,000/1,500' },
] as const

for (const { count, flags, touch, width, height, words, before, after } of DIGITS) {
	test.describe(`a decision that adds a digit to ${count}, ${before}, ${touch ? 'on touch' : 'with a mouse'} at ${width} x ${height}`, () => {
		test.use({ viewport: { width, height }, hasTouch: touch })

		// spec: LOUPE-001.51
		test('moves no button', async ({ page }) => {
			await page.clock.install()
			const loupe = await openLast(page, 'Cull', touch, flags)
			const row = loupe.locator('header.loupe-title-row')
			const flagged = row.locator('.loupe-title-row__flags')
			const mode = row.locator('.mode-label')
			const layout = async () => ({ ...await layoutOf(loupe) as object, flags: await widthOf(flagged), mode: await widthOf(mode), fit: await row.getAttribute('data-fit') })
			await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
			await setInfo(loupe, true)
			await expect(row).toContainText(before)
			await expect(mode).toContainText('/1,500')
			const at = await layout()
			await expect(row.locator('.loupe-title-row__words')).toHaveCSS('position', words ? 'static' : 'absolute')
			for (const [key, text] of [['p', after], ['u', before]] as const) {
				await page.keyboard.press(key)
				await expect(row).toContainText(text)
				await page.clock.fastForward(BUNDLE_IDLE_MS)
				await expect(row.locator('.save-state')).toHaveAttribute('data-settled', 'true')
				expect.soft(await layout(), key).toEqual(at)
			}
		})
	})
}
