// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { apiHeaders } from './files.ts'
import { useWideFont } from './loupe-header-devices.ts'
import { buttonPlaces, faults, FOLDER, headerUser, openLast, PHOTO, ROOT, SECOND_LINE, setInfo, withHeaderPhotos } from './loupe-header.ts'

withHeaderPhotos()

/** Landscape windows, a wider one in each group, down to where even the last form of the row takes a second line; from `ONE_LINE_MIN` on it takes one. */
const VERY_SMALL = [[[640, 360], [667, 375], [1440, 900]], [[568, 320], [521, 330], [1280, 800]], [[560, 340], [600, 350], [1366, 1024]]] as const
const ONE_LINE_MIN = 640

for (const touch of [false, true]) {
	for (const sizes of VERY_SMALL) {
		test.describe(`${touch ? 'on touch' : 'with a mouse'} from ${sizes[0][0]} x ${sizes[0][1]}`, () => {
			test.use({ viewport: { width: sizes[0][0], height: sizes[0][1] }, hasTouch: touch })

			/** Checks the row at each size: whole parts, one line where there is room for it, and the panel below a row that runs over it. */
			async function expectPanelClear(page: Page, loupe: Locator) {
				for (const [width, height] of sizes) {
					await page.setViewportSize({ width, height })
					await setInfo(loupe, true)
					const found = await faults(loupe)
					expect(width < ONE_LINE_MIN ? found.filter((fault) => fault !== SECOND_LINE) : found, `${width} x ${height}`).toEqual([])
				}
			}

			// spec: LOUPE-001.51
			test('starts the info panel below the title row of a pair', async ({ page }) => {
				const loupe = await openLast(page, 'Cull', touch)
				await expect(loupe.locator('.edit-chip')).toHaveCount(2)
				await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
				await expectPanelClear(page, loupe)
			})

			// spec: LOUPE-001.28, LOUPE-001.51
			test('starts the info panel below the title row of a RAW-only photo at 100 %, and zooming moves neither, nor a button', async ({ page }) => {
				await useWideFont(page)
				const deleted = await page.request.delete(`/remote.php/dav/files/${headerUser()}/${ROOT}/${FOLDER}/${PHOTO}.jpg`, { headers: await apiHeaders(page) })
				expect(deleted.status()).toBe(204)
				const loupe = await openLast(page, 'Browse', touch)
				const panel = loupe.getByRole('complementary', { name: 'Photo info' })
				const row = loupe.locator('header.loupe-title-row')
				const note = row.getByRole('img', { name: 'Embedded preview' })
				const zoom = loupe.getByRole('button', { name: 'Toggle fit and 100 percent' })
				// Its answer changes the row.
				await expect(loupe.locator('button.loupe-title-row__lookalikes:not([aria-busy])')).toHaveCount(1)
				await setInfo(loupe, true)
				for (const [width, height] of sizes) {
					await page.setViewportSize({ width, height })
					expect(await faults(loupe)).not.toContain('the row covers the info panel')
					const fitted = [await panel.boundingBox(), await row.boundingBox(), await zoom.boundingBox(), await buttonPlaces(row)]
					await zoom.press('Enter')
					await expect(note).toBeVisible()
					expect(await faults(loupe)).not.toContain('the row covers the info panel')
					expect([await panel.boundingBox(), await row.boundingBox(), await zoom.boundingBox(), await buttonPlaces(row)], `${width} x ${height}`).toEqual(fitted)
					await zoom.press('Enter')
					await expect(note).toBeHidden()
				}
				await zoom.press('Enter')
				await expectPanelClear(page, loupe)

				await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] })
				await faults(loupe)
				const icon = (await row.getAttribute('data-fit') ?? '').includes('embedded-word')
				expect(icon).toBe(sizes[0][0] <= 667)
				// A tooltip opens on focus only where the keyboard moved it (APP-002.2).
				await note.focus()
				await page.keyboard.press('Shift+Tab')
				await page.keyboard.press('Tab')
				await expect(note).toBeFocused()
				await expect(page.locator('#honeycomb-tip')).toContainText('Embedded preview')

				await page.setViewportSize({ width: 1440, height: 900 })
				await setInfo(loupe, false)
				await expect(note.getByText('Embedded preview')).toBeVisible()
				await expect(note.locator('svg')).toBeHidden()
			})
		})
	}
}
