// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { writesSettled } from './cull.ts'
import { EVERY, keepsRowWhole } from './loupe-header-devices.ts'
import { faults, LOOKUPS, openLast, setInfo, withHeaderPhotos } from './loupe-header.ts'

withHeaderPhotos()

keepsRowWhole([
	{ ...EVERY, name: 'with a mouse', touch: false, sizes: [[1440, 900], [1280, 800], [521, 800]] },
	{ ...EVERY, name: 'on a tablet', touch: true, sizes: [[820, 1180], [744, 1133], [1180, 820]] },
])

test.describe('with the keyboard', () => {
	test.use({ viewport: { width: 1180, height: 820 } })

	// spec: LOUPE-001.51
	test('hands the focus of a button that leaves the row to More', async ({ page }) => {
		const row = (await openLast(page, 'Browse')).locator('header.loupe-title-row')
		const leaving = row.getByRole('button', { name: 'Toggle Nextcloud navigation' })
		await leaving.focus()
		await expect(leaving).toBeFocused()

		await page.keyboard.press('i')

		await expect(leaving).toBeHidden()
		await expect(row.getByRole('button', { name: 'More', exact: true })).toBeFocused()
		await writesSettled(page)
	})
})

for (const [width, height] of [[521, 800], [1024, 768]] as const) {
	test.describe(`with a failed look-up at ${width} px`, () => {
		test.use({ viewport: { width, height } })

		// spec: LOUPE-001.44, LOUPE-001.51
		test('keeps the warning of the copies chip in the full row, and a tap asks again', async ({ page }) => {
			await page.route(LOOKUPS, (route) => route.fulfill({ status: 500, json: {} }))
			const loupe = await openLast(page, 'Cull')
			await setInfo(loupe, true)
			const row = loupe.locator('header.loupe-title-row')
			await expect(row).toHaveAttribute('data-fit', /copies-chip/)
			const failed = row.getByRole('button', { name: 'Copies and similar: check failed, try again', exact: true })
			await expect(failed).toBeVisible()
			await expect(failed.locator('svg')).toBeVisible()
			await expect(failed.getByText('Check failed')).toBeHidden()
			expect(await faults(loupe)).toEqual([])

			const asked = page.waitForRequest(LOOKUPS)
			await failed.press('Enter')
			await asked
			await writesSettled(page)
		})
	})
}
