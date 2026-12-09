// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, RAW, upload } from './files.ts'

const names = ['IMG_0001', 'IMG_0002', 'IMG_0003']
/** Longer than the tooltip's 500 ms long-press, as a slow tap on a tablet is. */
const SLOW_PRESS_MS = 700
const VIEWPORTS = { 'iPad landscape': { width: 1180, height: 820 }, phone: { width: 390, height: 844 } }

/** The flag of each JPEG of the folder by its path, as the listing carries it. */
async function flagsOf(page: Page, folder: string) {
	const listing = await page.request.get('/index.php/apps/honeycomb/api/v1/entries', { params: { path: `/${folder}` }, headers: await apiHeaders(page) })
	const { entries } = await listing.json() as { entries: { path: string, flag: string | null }[] }
	return Object.fromEntries(entries.filter(({ path }) => path.endsWith('.jpg')).map(({ path, flag }) => [path.split('/').pop()!.replace('.jpg', ''), flag]))
}

const rejected = (...rejects: string[]) => Object.fromEntries(names.map((name) => [name, rejects.includes(name) ? 'rejected' : 'unflagged']))

/** Culls a new folder of RAW+JPEG pairs. */
async function openFolder(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Press ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of names) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
		await upload(page, `${folder}/${name}.NEF`, RAW)
	}
	await cullFolder(page, folder)
	return folder
}

/** Opens the first photo in the loupe and dismisses the guide. */
async function openLoupe(page: Page, tap = false) {
	const tile = page.getByRole('gridcell', { name: /IMG_0001/ })
	await (tap ? tile.tap() : tile.click())
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const got = loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' })
	await (tap ? got.tap() : got.click())
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
	return loupe
}

/** A finger down on the button for `ms` of the page's clock, then lifted: one press. */
async function press(page: Page, button: Locator, ms: number) {
	const box = (await button.boundingBox())!
	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] })
	await page.clock.runFor(ms)
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

// spec: KEYS-001.19
test('rejects the focused photo by one X and the shown photo by one click on Reject', async ({ page }) => {
	const folder = await openFolder(page)
	await page.getByRole('gridcell', { name: /IMG_0001/ }).focus()
	await page.keyboard.press('x')
	await expect(page.getByRole('gridcell', { name: /IMG_0001/ })).toHaveClass(/photo-tile--rejected/)
	await page.keyboard.press('ArrowRight')
	await page.keyboard.press('Enter')
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()

	await loupe.getByRole('button', { name: 'Reject', exact: true }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeAttached()
	await page.keyboard.press('x')

	await writesSettled(page)
	expect(await flagsOf(page, folder)).toEqual(rejected(...names))
})

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
	test.describe(`on ${device}`, () => {
		test.use({ hasTouch: true, viewport })

		// spec: KEYS-001.19, APP-002.10
		test('rejects by one slow press on Reject in the loupe', async ({ page }) => {
			await page.clock.install()
			const folder = await openFolder(page)
			const loupe = await openLoupe(page, true)

			await press(page, loupe.getByRole('button', { name: 'Reject', exact: true }), SLOW_PRESS_MS)

			await expect(page.getByRole('tooltip')).toBeHidden()
			await writesSettled(page)
			expect(await flagsOf(page, folder)).toEqual(rejected('IMG_0001'))
		})

		// spec: KEYS-001.19, APP-002.10
		test('rejects the selection by one slow press on Reject in the selection bar', async ({ page }) => {
			await page.clock.install()
			const folder = await openFolder(page)
			await page.getByRole('grid', { name: 'Photos' }).press('Control+a')

			await press(page, page.locator('.action-bar').getByRole('button', { name: 'Reject', exact: true }), SLOW_PRESS_MS)

			await writesSettled(page)
			expect(await flagsOf(page, folder)).toEqual(rejected(...names))
		})
	})
}
