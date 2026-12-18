// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { openFolderPicker, putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, folderIdOf, JPEG, upload } from './files.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const DEVICES = [{ name: 'desktop', viewport: { width: 1440, height: 900 } }, { name: 'phone', viewport: { width: 390, height: 844 } }]

/** A library root whose folder `Counted` is done with its 2 photos, unflagged, a stored position of it saying 0 of 2, and a folder `Other`; returns the cull addresses. */
async function seed(page: Page): Promise<{ counted: string, countedAddress: string, other: string }> {
	const root = `Decided count ${randomUUID().slice(0, 8)}`
	const counted = `Counted ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await createFolder(page, `${root}/${counted}`)
	await createFolder(page, `${root}/Other`)
	const fileId = await upload(page, `${root}/${counted}/IMG_0001.jpg`, JPEG)
	await upload(page, `${root}/${counted}/IMG_0002.jpg`, JPEG)
	await upload(page, `${root}/Other/IMG_0003.jpg`, JPEG)
	await putSettings(page, { libraryRoots: [`/${root}`] })
	const headers = await apiHeaders(page)
	const done = await page.request.put(`${API}/library/folders/${await folderIdOf(page, `${root}/${counted}`)}/done`, { data: { photos: 2 }, headers })
	expect(done.status(), await done.text()).toBe(200)
	const stale = await page.request.put(`${API}/positions`, { data: { folderSet: { paths: [`/${root}/${counted}`], subfolders: false }, fileId, decided: 0, total: 2 }, headers })
	expect(stale.status(), await stale.text()).toBe(200)
	const address = (path: string) => `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [path], subfolders: false }))}`
	return { counted, countedAddress: address(`/${root}/${counted}`), other: address(`/${root}/Other`) }
}

for (const device of DEVICES) {
	test.describe(`on ${device.name}`, () => {
		test.use({ viewport: device.viewport })

		// spec: DECISIONS-002.24
		test('shows one decided count for a done folder in Recent, the picker and its cull', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const { counted, countedAddress, other } = await seed(page)

			await page.goto(other)
			await page.reload()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(1)
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await toggle.click()
			}
			const recent = page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: counted })
			await expect(recent).toContainText('2 of 2 photos decided')
			await page.screenshot({ path: testInfo.outputPath(`decided-count-recent-${device.name}.png`) })

			const picker = await openFolderPicker(page)
			await expect(picker.locator('.picker-recent-sets__row', { hasText: counted })).toContainText('2 of 2 photos decided')

			await page.goto(countedAddress)
			await page.reload()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
			const progress = page.locator(device.name === 'phone' ? '.cull-progress__count-short' : '.cull-progress__count')
			await expect(progress).toHaveText(device.name === 'phone' ? '2 of 2 decided' : '2 of 2 photos decided')
			await page.screenshot({ path: testInfo.outputPath(`decided-count-toolbar-${device.name}.png`) })
		})
	})
}
