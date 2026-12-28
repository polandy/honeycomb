// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { E2E_SETTINGS, openFolderPicker, putSettings, resetViewState } from './cull.ts'
import { apiHeaders, createFolder, deleteFile, folderIdOf, JPEG, upload } from './files.ts'

const API = '/index.php/apps/honeycomb/api/v1'
const DEVICES = [{ name: 'desktop', viewport: { width: 1440, height: 900 } }, { name: 'phone', viewport: { width: 390, height: 844 } }]

// The admin's library roots are shared: left set, the folder picker of every later spec offers only them.
test.afterEach(async ({ page }) => {
	await putSettings(page, E2E_SETTINGS)
})

/** A library root whose folder `Counted` is done with its 2 photos, unflagged, a stored position of it saying 0 of 2, and a folder `Other` of 2 photos whose stored position says 2 of 2; returns the names and the cull addresses. */
async function seed(page: Page): Promise<{ counted: string, countedAddress: string, other: string, otherAddress: string }> {
	const root = `Decided count ${randomUUID().slice(0, 8)}`
	const counted = `Counted ${randomUUID().slice(0, 8)}`
	const other = `Other ${randomUUID().slice(0, 8)}`
	await createFolder(page, root)
	await createFolder(page, `${root}/${counted}`)
	await createFolder(page, `${root}/${other}`)
	const fileId = await upload(page, `${root}/${counted}/IMG_0001.jpg`, JPEG)
	await upload(page, `${root}/${counted}/IMG_0002.jpg`, JPEG)
	const otherId = await upload(page, `${root}/${other}/IMG_0003.jpg`, JPEG)
	await upload(page, `${root}/${other}/IMG_0004.jpg`, JPEG)
	await putSettings(page, { libraryRoots: [`/${root}`] })
	const headers = await apiHeaders(page)
	const done = await page.request.put(`${API}/library/folders/${await folderIdOf(page, `${root}/${counted}`)}/done`, { data: { photos: 2 }, headers })
	expect(done.status(), await done.text()).toBe(200)
	const stale = await page.request.put(`${API}/positions`, { data: { folderSet: { paths: [`/${root}/${counted}`], subfolders: false }, fileId, decided: 0, total: 2 }, headers })
	expect(stale.status(), await stale.text()).toBe(200)
	const ahead = await page.request.put(`${API}/positions`, { data: { folderSet: { paths: [`/${root}/${other}`], subfolders: false }, fileId: otherId, decided: 2, total: 2 }, headers })
	expect(ahead.status(), await ahead.text()).toBe(200)
	const address = (path: string) => `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [path], subfolders: false }))}`
	return { counted, countedAddress: address(`/${root}/${counted}`), other, otherAddress: address(`/${root}/${other}`) }
}

/** A library root whose year folder holds 4 photos in two subfolders, and the stored position of the year with its subfolders as a build before #962 left it: 3 of 4 decided, at a photo deleted since; returns the year's name and cull address. */
async function seedUpgraded(page: Page): Promise<{ name: string, address: string }> {
	const root = `Upgraded ${randomUUID().slice(0, 8)}`
	const name = `2025 ${randomUUID().slice(0, 8)}`
	const year = `/${root}/${name}`
	for (const folder of [root, `${root}/${name}`, `${root}/${name}/A`, `${root}/${name}/B`]) {
		await createFolder(page, folder)
	}
	for (const file of ['A/IMG_0001.jpg', 'A/IMG_0002.jpg', 'B/IMG_0003.jpg', 'B/IMG_0004.jpg']) {
		await upload(page, `${year}/${file}`, JPEG)
	}
	const gone = await upload(page, `${year}/B/IMG_0005.jpg`, JPEG)
	await deleteFile(page, `${year}/B/IMG_0005.jpg`)
	await putSettings(page, { libraryRoots: [`/${root}`] })
	const stored = await page.request.put(`${API}/positions`, { data: { folderSet: { paths: [year], subfolders: true }, fileId: gone, decided: 3, total: 4 }, headers: await apiHeaders(page) })
	expect(stored.status(), await stored.text()).toBe(200)
	return { name, address: `/index.php/apps/honeycomb/#cull=${encodeURIComponent(JSON.stringify({ v: 1, paths: [year], subfolders: true }))}` }
}

for (const device of DEVICES) {
	test.describe(`on ${device.name}`, () => {
		test.use({ viewport: device.viewport })

		// spec: DECISIONS-002.24
		test('keeps the toolbar, Recent and the picker on one decided count while photos are decided and undone', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const { counted, countedAddress, other, otherAddress } = await seed(page)
			const progress = page.locator(device.name === 'phone' ? '.cull-progress__count-short' : '.cull-progress__count')
			const said = (decided: number, total: number) => (device.name === 'phone' ? `${decided} of ${total} decided` : `${decided} of ${total} photos decided`)

			// the stale stored count of Counted takes the toolbar's once its count is final
			const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/positions') && response.request().method() === 'PUT')
			await page.goto(countedAddress)
			await page.reload()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
			await expect(progress).toHaveText(said(2, 2))
			expect((await saved).request().postDataJSON()).toMatchObject({ decided: 2, total: 2 })

			await page.goto(otherAddress)
			await page.reload()
			await expect(page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')).toHaveCount(2)
			await expect(progress).toHaveText(said(0, 2))
			const toggle = page.locator('.app-navigation-toggle')
			const navigation = page.getByRole('navigation', { name: 'honeycomb navigation' })
			/** Asserts what *Recent* says of the folder, the navigation opened for it and on a phone closed again. */
			const recentSays = async (name: string, text: string, shot = '') => {
				if (await toggle.getAttribute('aria-expanded') !== 'true') {
					await toggle.click()
				}
				await expect(navigation.getByRole('link', { name })).toContainText(text)
				if (shot !== '') {
					await page.screenshot({ path: testInfo.outputPath(`decided-count-${shot}-${device.name}.png`) })
				}
				if (device.name === 'phone') {
					await toggle.click()
					await expect(toggle).toHaveAttribute('aria-expanded', 'false')
				}
			}
			await recentSays(counted, '2 of 2 photos decided')
			await recentSays(other, '0 of 2 photos decided')

			await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first().focus()
			await page.keyboard.press('p')
			await expect(progress).toHaveText(said(1, 2))
			await recentSays(other, '1 of 2 photos decided', 'recent')
			await page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell').first().focus()
			await page.keyboard.press('Control+z')
			await expect(progress).toHaveText(said(0, 2))
			await recentSays(other, '0 of 2 photos decided')

			const picker = await openFolderPicker(page)
			await expect(picker.locator('.picker-recent-sets__row', { hasText: counted })).toContainText('2 of 2 photos decided')
			await expect(picker.locator('.picker-recent-sets__row', { hasText: other })).toContainText('0 of 2 photos decided')
			await page.screenshot({ path: testInfo.outputPath(`decided-count-picker-${device.name}.png`) })
		})

		// spec: DECISIONS-002.10, DECISIONS-002.24
		test('says the toolbar\'s count in Recent, Continue and the picker for a stored position whose photo is gone, after a grid decision', async ({ page }, testInfo) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page)
			const year = await seedUpgraded(page)
			const progress = page.locator(device.name === 'phone' ? '.cull-progress__count-short' : '.cull-progress__count')
			const name = `${year.name} + subfolders`

			await page.goto(year.address)
			await page.reload()
			const grid = page.getByRole('grid', { name: 'Photos' })
			await expect(grid.getByRole('gridcell')).toHaveCount(4)
			await expect(progress).toHaveText(device.name === 'phone' ? '0 of 4 decided' : '0 of 4 photos decided')
			const saved = page.waitForResponse((response) => response.url().endsWith('/api/v1/positions') && response.request().method() === 'PUT' && response.request().postDataJSON().decided === 1)
			await grid.getByRole('gridcell').first().focus()
			await page.keyboard.press('p')
			await expect(progress).toHaveText(device.name === 'phone' ? '1 of 4 decided' : '1 of 4 photos decided')
			expect((await saved).request().postDataJSON()).toMatchObject({ decided: 1, total: 4 })

			await page.goto('/index.php/apps/honeycomb/')
			await expect(page.getByRole('region', { name: 'Continue' })).toContainText('1 of 4 photos decided')
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
			const toggle = page.locator('.app-navigation-toggle')
			if (await toggle.getAttribute('aria-expanded') !== 'true') {
				await toggle.click()
			}
			await expect(page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name })).toContainText('1 of 4 photos decided')
			await page.screenshot({ path: testInfo.outputPath(`decided-count-upgraded-${device.name}.png`) })
			if (device.name === 'phone') {
				await toggle.click()
				await expect(toggle).toHaveAttribute('aria-expanded', 'false')
			}
			const picker = await openFolderPicker(page)
			await expect(picker.locator('.picker-recent-sets__row', { hasText: name })).toContainText('1 of 4 photos decided')
		})
	})
}
