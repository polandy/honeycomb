// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { appSettled } from './cull.ts'

const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
const ADDRESS = `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [''], subfolders: true }))}`

// spec: APP-001.28
test('shows an error state with Try again, not No folder chosen, when the entries cannot be listed', async ({ page }, testInfo) => {
	let fail = true
	await page.route(ENTRIES, (route) => (fail ? route.fulfill({ status: 500, body: '' }) : route.continue()))
	await page.goto(ADDRESS)
	await appSettled(page)

	await expect(page.getByRole('main').getByRole('note', { name: 'Could not open Home + subfolders.' })).toBeVisible()
	await expect(page.getByRole('main').getByText('No folder chosen')).toBeHidden()
	await expect(page.getByRole('main').getByRole('button', { name: 'Choose a folder…' })).toBeVisible()

	await page.getByRole('main').screenshot({ path: testInfo.outputPath('list-failed.png') })

	fail = false
	await page.getByRole('main').getByRole('button', { name: 'Try again' }).click()
	await expect(page.getByRole('main').getByRole('note', { name: 'Could not open Home + subfolders.' })).toBeHidden()
})

// spec: APP-001.28
test('tells a too large answer to pick fewer folders', async ({ page }, testInfo) => {
	await page.route(ENTRIES, (route) => route.fulfill({ status: 413, contentType: 'application/json', body: JSON.stringify({ error: 'too-large' }) }))
	await page.goto(ADDRESS)
	await appSettled(page)

	await expect(page.getByRole('main').getByRole('note', { name: 'Could not open Home + subfolders: it is too large, pick fewer folders.' })).toBeVisible()
	await expect(page.getByRole('main').getByText('No folder chosen')).toBeHidden()
	await page.getByRole('main').screenshot({ path: testInfo.outputPath('too-large.png') })
})
