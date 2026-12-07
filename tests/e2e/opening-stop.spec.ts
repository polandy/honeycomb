// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Route } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { appSettled } from './cull.ts'

const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
const ADDRESS = `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [''], subfolders: true }))}`

// spec: LISTING-003.29, LISTING-003.30
test('names the step while a folder set lists, and Stop leads to the folders screen without opening it', async ({ page }, testInfo) => {
	const held: Route[] = []
	await page.route(ENTRIES, (route) => {
		held.push(route)
	})
	await page.goto(ADDRESS)
	await appSettled(page)

	const main = page.getByRole('main')
	await expect(main.getByText('Listing photos: 0 of 1 folder…')).toBeVisible()
	await expect(main.getByRole('progressbar', { name: 'Listing photos' })).toHaveAttribute('aria-valuemax', '1')
	await main.screenshot({ path: testInfo.outputPath('opening-step.png') })

	await main.getByRole('button', { name: 'Stop' }).click()

	await expect(page.locator('.folders-home')).toBeVisible()
	await expect(main.getByText('Listing photos: 0 of 1 folder…')).toBeHidden()
	await expect(page.getByText('Could not open')).toHaveCount(0)
	expect(held).toHaveLength(1)
})
