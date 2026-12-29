// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { appSettled, putSettings, resetViewState, viewStateSaved } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { deleteUser, logIn, occ, withoutSampleFiles } from './server.ts'

/** A library root with a trip of three days. */
const PHOTOS: Record<string, number> = { 'Iceland/Day 1': 3, 'Iceland/Day 2': 1, 'Iceland/Day 3': 2 }
const ROOT = 'Library'
const DAY_1 = `#/browse/${ROOT}/Iceland/Day%201?v=1`
const DAY_2 = `#/browse/${ROOT}/Iceland/Day%202?v=1`
const DAY_3 = `#/browse/${ROOT}/Iceland/Day%203?v=1`
const DEVICES = [
	{ name: 'phone-360', width: 360, height: 800, narrow: true },
	{ name: 'phone-390', width: 390, height: 844, narrow: true },
	{ name: 'tablet-landscape', width: 1194, height: 834, narrow: false },
]
const DESKTOP = { name: 'desktop', width: 1440, height: 900, narrow: false }

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }
test.beforeEach(async ({ page }) => {
	user = { username: `history-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	occ(['user:add', '--password-from-env', user.username], { OC_PASS: user.password })
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const path of [ROOT, `${ROOT}/Iceland`, ...Object.keys(PHOTOS).map((folder) => `${ROOT}/${folder}`)]) {
		await createFolder(page, path, user.username)
	}
	for (const [folder, photos] of Object.entries(PHOTOS)) {
		for (let photo = 1; photo <= photos; photo++) {
			await upload(page, `${ROOT}/${folder}/IMG_000${photo}.jpg`, JPEG, user.username)
		}
	}
	await putSettings(page, { libraryRoots: [`/${ROOT}`] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Opens the app at `hash` in a new page load, as a pasted address or a new visit does, and waits until it has settled. */
async function openAt(page: Page, hash: string) {
	// A goto that changes only the hash would stay in the open page.
	await page.goto('about:blank')
	await page.goto(`/index.php/apps/honeycomb/${hash}`)
	await appSettled(page)
}

/** Opens the folder named `name` the way the device offers: the tree beside the grid, or the sheet behind the folder button. */
async function chooseFolder(page: Page, narrow: boolean, current: string, name: string) {
	if (narrow) {
		await page.getByRole('button', { name: `Folders, current: ${current}` }).click()
		await page.getByRole('dialog', { name: 'Folders' }).getByRole('treeitem', { name: new RegExp(`^${name}`) }).click()
	} else {
		await page.getByRole('tree', { name: 'Folders' }).getByRole('treeitem', { name: new RegExp(`^${name}`) }).click()
	}
}

/** The number of photos the grid lists. */
const cells = (page: Page) => page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell')

/** Waits until the folder of `hash` shows its photos without the loupe, under exactly that address. */
async function expectFolder(page: Page, hash: string, photos: number) {
	await expect(cells(page)).toHaveCount(photos)
	await expect(page.getByRole('dialog', { name: 'Loupe' })).toBeHidden()
	await expect(page).toHaveURL((url) => url.hash === hash)
}

/** Stores the resume position an earlier cull of Day 2 left; looking in Browse stores none (DECISIONS-002.21). */
async function culledDay2(page: Page) {
	const fileId = await upload(page, `${ROOT}/Iceland/Day 2/IMG_0001.jpg`, JPEG, user.username)
	const stored = await page.request.put('/index.php/apps/honeycomb/api/v1/positions', {
		data: { folderSet: { paths: [`/${ROOT}/Iceland/Day 2`], subfolders: false }, fileId, decided: 0, total: 1 },
		headers: await apiHeaders(page),
	})
	expect(stored.status(), await stored.text()).toBe(200)
}

/** Neither the page nor an element of it reaches past the viewport's right edge. */
async function expectNoSidewaysScroll(page: Page) {
	const { scroll, client, past } = await page.evaluate(() => ({
		scroll: document.documentElement.scrollWidth,
		client: document.documentElement.clientWidth,
		past: [...document.querySelectorAll('body *')].filter((each) => {
			const box = each.getBoundingClientRect()
			return box.width > 0 && box.right > document.documentElement.clientWidth + 1 && getComputedStyle(each).position !== 'fixed'
		}).map((each) => each.className).slice(0, 5),
	}))
	expect(scroll).toBeLessThanOrEqual(client)
	expect(past, 'elements past the viewport').toEqual([])
}

for (const device of DEVICES) {
	test.describe(device.name, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.narrow, isMobile: device.narrow })

		// spec: BROWSE-006.3
		test('walks the folders with Back and Forward', async ({ page }, testInfo) => {
			await openAt(page, DAY_1)
			await expect(cells(page)).toHaveCount(3)
			await chooseFolder(page, device.narrow, 'Day 1', 'Day 2')
			await expect(cells(page)).toHaveCount(1)
			await expect(page).toHaveURL(new RegExp(`${DAY_2.replace(/[?]/g, '\\?')}$`))

			await page.goBack()
			await expect(cells(page)).toHaveCount(3)
			await expect(page).toHaveURL(new RegExp(`${DAY_1.replace(/[?]/g, '\\?')}$`))
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath(`browse-history-back-${device.name}.png`) })

			await page.goForward()
			await expect(cells(page)).toHaveCount(1)
			await expectNoSidewaysScroll(page)
		})

		// spec: BROWSE-006.4
		test('adds no history entry for opening or stepping photos', async ({ page }) => {
			await openAt(page, DAY_2)
			await expect(cells(page)).toHaveCount(1)
			await chooseFolder(page, device.narrow, 'Day 2', 'Day 1')
			await expect(cells(page)).toHaveCount(3)

			await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
			const saved = viewStateSaved(page)
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await saved
			await page.keyboard.press('ArrowRight')
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
			await page.keyboard.press('ArrowRight')
			await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeAttached()
			await expect(page).toHaveURL(/#\/browse\/Library\/Iceland\/Day%201\?v=1&photo=\d+$/)

			await page.goBack()
			await expect(page).toHaveURL(new RegExp(`${DAY_2.replace(/[?]/g, '\\?')}$`))
			await expect(loupe).toBeHidden()
			await expect(cells(page)).toHaveCount(1)
		})

		// spec: BROWSE-006.7
		test('reloads a deep address on the photo it names', async ({ page }, testInfo) => {
			await openAt(page, DAY_1)
			await page.getByRole('gridcell', { name: 'IMG_0003, JPG only' }).click()
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeAttached()
			const saved = viewStateSaved(page)
			await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
			await saved
			await expect(page).toHaveURL(/#\/browse\/Library\/Iceland\/Day%201\?v=1&photo=\d+$/)

			await page.reload()
			await appSettled(page)

			await expect(loupe.getByRole('heading', { name: 'IMG_0003' })).toBeAttached()
			await expect(loupe.getByRole('img', { name: 'IMG_0003' })).toHaveJSProperty('complete', true)
			await expectNoSidewaysScroll(page)
			await page.screenshot({ path: testInfo.outputPath(`browse-history-reload-${device.name}.png`) })
		})

		// spec: BROWSE-006.8
		test('ignores an address without its version', async ({ page }) => {
			await openAt(page, `#/browse/${ROOT}/Iceland/Day%202?photo=1`)

			await expect(cells(page)).not.toHaveCount(0)
			await expect(page.getByRole('dialog', { name: 'Loupe' })).toBeHidden()
			await expect(page.getByText('This folder is no longer there')).toBeHidden()
			await expectNoSidewaysScroll(page)
		})

		// spec: BROWSE-006.11
		test('opens a cull address in the Cull view', async ({ page }) => {
			const cull = encodeURIComponent(JSON.stringify({ v: 1, paths: [`/${ROOT}/Iceland/Day 1`], subfolders: false }))
			await openAt(page, `#cull=${cull}`)

			await expect(cells(page)).toHaveCount(3)
			await expect(page).toHaveURL(/#\/browse\/Library\/Iceland\/Day%201\?v=1&view=cull$/)
			// The end row joins the grid once the listing is complete; its buttons and key caps are the widest part of the page.
			await expect(page.getByRole('rowheader', { name: /^End of Day 1/ })).toBeVisible()
			if (device.narrow) {
				// A key cap would push a wide font's button label out of the phone's width.
				await expect(page.getByRole('rowheader').locator('kbd:visible')).toHaveCount(0)
			}
			await expectNoSidewaysScroll(page)
		})
	})
}

for (const device of [...DEVICES, DESKTOP]) {
	test.describe(`${device.name}, after a loupe`, () => {
		test.use({ viewport: { width: device.width, height: device.height }, hasTouch: device.narrow, isMobile: device.narrow })

		for (const loupeAtBack of ['closed', 'open'] as const) {
			// spec: BROWSE-006.14
			test(`walks Back and Forward with the loupe ${loupeAtBack}`, async ({ page }, testInfo) => {
				await culledDay2(page)
				await openAt(page, DAY_3)
				await expectFolder(page, DAY_3, 2)
				await chooseFolder(page, device.narrow, 'Day 3', 'Day 1')
				await expectFolder(page, DAY_1, 3)
				await chooseFolder(page, device.narrow, 'Day 1', 'Day 2')
				await expectFolder(page, DAY_2, 1)
				const entries = await page.evaluate(() => window.history.length)

				await page.getByRole('gridcell', { name: 'IMG_0001, JPG only' }).click()
				const loupe = page.getByRole('dialog', { name: 'Loupe' })
				await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
				const saved = viewStateSaved(page)
				await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
				await saved
				await expect(page).toHaveURL(/Day%202\?v=1&photo=\d+$/)
				if (loupeAtBack === 'closed') {
					await page.keyboard.press('Escape')
					await expectFolder(page, DAY_2, 1)
				}

				await page.goBack()
				await expectFolder(page, DAY_1, 3)
				await expectNoSidewaysScroll(page)
				await page.screenshot({ path: testInfo.outputPath(`browse-history-loupe-back-${device.name}.png`) })
				await page.goForward()
				if (loupeAtBack === 'closed') {
					await expectFolder(page, DAY_2, 1)
					// The offer joins the toolbar once the positions are read; it is the widest state of the row.
					await expect(page.getByRole('button', { name: 'Continue where you left off' })).toBeVisible()
				} else {
					await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
					await expect(page).toHaveURL(/Day%202\?v=1&photo=\d+$/)
				}
				await expectNoSidewaysScroll(page)
				await page.goBack()
				await expectFolder(page, DAY_1, 3)
				await page.goBack()
				await expectFolder(page, DAY_3, 2)
				await expectNoSidewaysScroll(page)
				expect(await page.evaluate(() => window.history.length)).toBe(entries)
			})
		}
	})
}
