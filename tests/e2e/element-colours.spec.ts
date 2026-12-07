// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { SCHEMES } from './a11y.ts'
import { contrast, style, surface } from './contrast.ts'
import { cullFolder, E2E_SETTINGS, putSettings, resetViewState } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { leavePage, logIn, occ } from './server.ts'
import { openStatistics } from './statistics.ts'

// WCAG 1.4.11: a part of a graphic needs 3:1 against what it stands on; WCAG 1.4.3: text 4.5:1.
const MIN_GRAPHIC_CONTRAST = 3
const MIN_TEXT_CONTRAST = 4.5
const ALICE = { username: 'alice', password: 'honeycomb-e2e-alice-password' }
const READ = { pictures: 100, picked: 40, rejected: 30, rated: 10 }
const ANSWER = { counters: [], firstDay: null, today: '2026-11-26', seriesDoneBefore: 0, read: READ }

for (const scheme of SCHEMES) {
	test.describe(`in the ${scheme} theme`, () => {
		test.use({ colorScheme: scheme })

		test.afterEach(async ({ page }) => {
			await putSettings(page, E2E_SETTINGS)
		})

		// spec: STATS-001.87
		test('draws the read bar in colours that stand out from the page', async ({ page }) => {
			await openStatistics(page, ANSWER)
			const split = page.locator('.statistics-read__split')
			await expect(split).toBeVisible()
			const ground = await surface(split)
			for (const part of ['picked', 'rejected']) {
				expect(contrast(await style(split.locator(`.statistics-read__${part}`), 'backgroundColor'), ground), part).toBeGreaterThanOrEqual(MIN_GRAPHIC_CONTRAST)
			}
		})

		// spec: DELETE-002.30
		test('frames a reject neutrally and in a colour that stands out from the dialog', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const folder = `Frame ${randomUUID().slice(0, 8)}`
			await createFolder(page, folder)
			await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
			await cullFolder(page, folder)
			await page.getByRole('gridcell').click()
			await page.getByRole('dialog', { name: 'Loupe' }).getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await page.keyboard.press('x')
			await page.keyboard.press('Control+Backspace')
			const review = page.getByRole('dialog', { name: 'Review rejects' })
			const tile = review.locator('.picture-thumbs__tile--error')
			await expect(tile).toBeVisible()
			// The dialog focuses its first tile; the focus ring would hide the frame's own colour.
			await tile.evaluate((element) => element.blur())
			await page.mouse.move(0, 0)
			expect(contrast(await style(tile, 'borderTopColor'), await surface(tile))).toBeGreaterThanOrEqual(MIN_GRAPHIC_CONTRAST)
		})
	})
}

test.describe('as a user with two Immich connections', () => {
	test.use({ storageState: { cookies: [], origins: [] } })

	test.beforeAll(() => {
		occ(['user:add', '--password-from-env', ALICE.username], { OC_PASS: ALICE.password })
	})

	test.afterEach(async ({ page }) => {
		await leavePage(page)
	})

	test.afterAll(() => {
		occ(['user:delete', ALICE.username])
	})

	for (const scheme of SCHEMES) {
		test.describe(`in the ${scheme} theme`, () => {
			test.use({ colorScheme: scheme })

			// spec: IMMICH-001.29
			test('frames the result of a working and a refused connection and keeps its text readable', async ({ page }) => {
				await logIn(page, ALICE)
				await page.goto('/index.php/apps/honeycomb/')
				await page.getByRole('button', { name: 'Immich', exact: true }).click()
				const entries = page.getByRole('navigation').locator('.list-item__wrapper')
				for (const [label, state] of [['Family phones', 'ok'], ['Anna\'s phone', 'failed']] as const) {
					await entries.filter({ hasText: label }).click()
					await page.getByRole('navigation').getByRole('link', { name: 'Connection details' }).click()
					const dialog = page.getByRole('dialog', { name: 'Immich connection' })
					await dialog.getByRole('button', { name: 'Test connection' }).click()
					const result = dialog.locator('.immich-connection__result')
					await expect(result).toBeVisible()
					await expect(result).toHaveClass(state === 'ok' ? /^(?!.*--failed)/ : /--failed/)
					expect(await result.evaluate((element) => parseFloat(getComputedStyle(element).borderTopWidth))).toBeGreaterThan(0)
					expect(contrast(await style(result, 'borderTopColor'), await surface(result.locator('..')))).toBeGreaterThanOrEqual(MIN_GRAPHIC_CONTRAST)
					expect(contrast(await style(result, 'color'), await style(result, 'backgroundColor')), label).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
					await page.keyboard.press('Escape')
				}
			})
		})
	}
})
