// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'

const ENTRIES = '**/apps/honeycomb/api/v1/entries**'
const ADDRESS = `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [''], subfolders: true }))}`
const CAP = 20_000
const NOTICE = 'Showing the first 20,000 of 20,312 photos by capture time – pick fewer folders to see the rest'

/** Answers the entries request as the server cuts a set of `total` photos: the uploaded photo repeated as distinct photos, at most CAP of them. */
async function listPhotos(page: Page, total: number) {
	const root = `Cap ${randomUUID().slice(0, 8)}`
	await page.goto('/index.php/apps/honeycomb/')
	await createFolder(page, root)
	await upload(page, `${root}/IMG_0001.jpg`, JPEG)
	await page.route(ENTRIES, async (route) => {
		const body = await (await route.fetch()).json() as { entries: { fileId: number, path: string }[] }
		const photo = body.entries.find((entry) => entry.path.endsWith(`/${root}/IMG_0001.jpg`))
		if (photo === undefined) {
			throw new Error(`The listing lacks the uploaded photo of ${root}`)
		}
		const entries = Array.from({ length: Math.min(total, CAP) }, (_, index) => ({ ...photo, fileId: 9_000_000 + index, path: `/Cap/IMG_${index}.jpg` }))
		await route.fulfill({ json: { ...body, entries, truncated: total > CAP, total } })
	})
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 393, height: 700 }]] as const) {
	test.describe(name, () => {
		test.use({ viewport })

		// spec: GRID-001.11, GRID-001.27
		test('tells above the cap how many photos the grid shows', async ({ page }, testInfo) => {
			await listPhotos(page, CAP + 312)
			await page.goto(ADDRESS)
			await page.reload()
			await appSettled(page)

			await expect(page.getByText(NOTICE)).toBeVisible()
			await expect(page.locator('.cull-progress')).toHaveAttribute('data-tip', '0 of 20,000 shown photos decided')
			await page.screenshot({ path: testInfo.outputPath(`cap-notice-${name}.png`) })
		})

		// spec: GRID-001.11, GRID-001.27
		test('shows no notice at the cap', async ({ page }) => {
			await listPhotos(page, CAP)
			await page.goto(ADDRESS)
			await page.reload()
			await appSettled(page)

			await expect(page.getByRole('grid', { name: 'Photos' })).toBeVisible()
			await expect(page.getByText(/^Showing the first/)).toBeHidden()
			await expect(page.locator('.cull-progress')).not.toHaveAttribute('data-tip')
		})
	})
}
