// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'

const APP = '/index.php/apps/honeycomb'

// spec: SERIES-004.37
test('the Similarity intro tells a series from a copy', async ({ page }, testInfo) => {
	await page.goto(`${APP}/similarity`)

	await expect(page.getByText('A series is a few shots of one scene that you compare in the cull to choose among; copies of the same shot are found by Duplicates.')).toBeVisible()
	await page.screenshot({ path: testInfo.outputPath('similarity-intro.png'), animations: 'disabled' })
})

// spec: DUPLICATES-004.8, DUPLICATES-004.5
test('the Duplicates intro tells a copy from a series and its Near-duplicates link opens the cull', async ({ page }, testInfo) => {
	await page.goto(`${APP}/duplicates`)

	await expect(page.getByText('Shots of one scene to choose among are series, in the cull.')).toBeVisible()
	const link = page.getByRole('link', { name: 'Near-duplicates and bursts: see the series in the cull' })
	await expect(link).toHaveAttribute('href', /\/apps\/honeycomb\/$/)
	await expect(page.getByRole('tab', { name: /Near-duplicates/ })).toHaveCount(0)
	await page.screenshot({ path: testInfo.outputPath('duplicates-intro.png'), animations: 'disabled' })
	await link.click()

	await expect(page.getByRole('heading', { name: 'Duplicates' })).toHaveCount(0)
	await expect(page.getByRole('button', { name: 'Duplicates' }).or(page.getByRole('link', { name: 'Duplicates' })).first()).toBeVisible()
})
