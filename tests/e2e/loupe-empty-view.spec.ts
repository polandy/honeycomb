// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserContextOptions, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { expectAccessible } from './a11y.ts'
import { appSettled, BAR_SETTINGS, putSettings, resetViewState, writesSettled } from './cull.ts'
import { switchToCull } from './end-card.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { shows } from './loupe-open.ts'
import { addUser, deleteUser, logIn, withoutSampleFiles } from './server.ts'

const ROOT = 'Library'
const DEVICES: Record<string, BrowserContextOptions> = {
	phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
	tablet: { viewport: { width: 744, height: 1133 }, isMobile: true, hasTouch: true },
	'tablet-landscape': { viewport: { width: 1133, height: 744 }, isMobile: true, hasTouch: true },
	'phone-landscape': { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
	desktop: { viewport: { width: 1280, height: 800 } },
}

test.use({ storageState: { cookies: [], origins: [] } })
withoutSampleFiles()

let user = { username: '', password: '' }

test.beforeEach(async ({ page }) => {
	user = { username: `empty-${randomUUID().slice(0, 8)}`, password: `e2e-${randomUUID()}` }
	await addUser(user)
	await logIn(page, user)
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	for (const [at, path] of [ROOT, `${ROOT}/Alps`, `${ROOT}/Trip`].entries()) {
		await createFolder(page, path, user.username)
		if (at > 0) {
			await upload(page, `${path}/IMG_000${at}.jpg`, withCaptureTime(JPEG, `2026:10:12 1${at}:00:00`), user.username)
		}
	}
	await putSettings(page, { ...BAR_SETTINGS, libraryRoots: [`/${ROOT}`] })
})

test.afterEach(async ({ page }) => {
	await deleteUser(user.username, page)
})

/** Opens the Cull view's loupe on the only photo of Alps, the tree's first folder. */
async function openAlps(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await expect(page.getByRole('button', { name: 'More for Trip' })).toBeVisible()
	await appSettled(page)
	const toggle = page.locator('.app-navigation-toggle')
	if (await toggle.getAttribute('aria-expanded') !== 'true') {
		await toggle.click()
	}
	await page.getByRole('navigation', { name: 'honeycomb navigation' }).getByRole('link', { name: 'Browse', exact: true }).click()
	const cell = page.getByRole('grid', { name: 'Photos' }).getByRole('gridcell', { name: /^IMG_0001/ })
	await expect(cell).toBeVisible()
	await switchToCull(page)
	await cell.click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await shows(loupe, 'IMG_0001')
	return loupe
}

/** The places of Undo, Reject and Next, in the bar or at the edges. */
async function boxes(loupe: Locator) {
	const controls = loupe.locator('.loupe-bar, .loupe-edges')
	return Promise.all(['Undo', 'Reject', 'Next'].map((name) => controls.getByRole('button', { name, exact: true }).boundingBox()))
}

type Box = NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The empty loupe: its message, its disabled controls in their places and no sideways scroll (LOUPE-002.31). */
async function expectEmpty(page: Page, loupe: Locator, places: Awaited<ReturnType<typeof boxes>>) {
	await expect(loupe.getByText('No photos in this folder')).toBeVisible()
	await expect(loupe.getByRole('button', { name: 'Back to the grid' })).toBeInViewport({ ratio: 1 })
	await expectAccessible(page, 'the empty loupe')
	await expect(loupe.locator('.loupe-title-row__count')).toHaveText('0 photos')
	for (const name of ['Reject', 'Next', 'Pick']) {
		await expect(loupe.getByRole('button', { name, exact: true })).toBeDisabled()
	}
	expect(await boxes(loupe)).toEqual(places)
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
}

for (const [name, device] of Object.entries(DEVICES)) {
	test.describe(`an empty view on a ${name}`, () => {
		test.use(device)

		// spec: LOUPE-002.30, LOUPE-002.31
		test('keeps the bar when the last photo is rejected, undone and the emptied folder is stepped back into', async ({ page }, testInfo) => {
			const loupe = await openAlps(page)
			const press = (locator: Locator) => (device.hasTouch ? locator.tap() : locator.click())
			const button = (label: string) => loupe.getByRole('button', { name: label, exact: true })
			const card = loupe.locator('.loupe-end-card')
			const places = await boxes(loupe)

			await press(button('Reject'))
			await expect(card).toBeVisible()
			expect(await boxes(loupe)).toEqual(places)
			await page.screenshot({ path: testInfo.outputPath(`end-${name}.png`) })
			const covered = await card.boundingBox()
			for (const place of places) {
				expect(overlaps(covered!, place!)).toBe(false)
			}
			await press(button('Undo'))
			await expect(card).toHaveCount(0)
			await shows(loupe, 'IMG_0001')
			await expect(button('Reject')).toHaveAttribute('aria-pressed', 'false')

			await press(button('Reject'))
			await writesSettled(page)
			await press(card.getByRole('button', { name: /^Next folder/ }))
			await shows(loupe, 'IMG_0002')
			await press(button('Next'))
			await press(card.getByRole('button', { name: /^Previous folder/ }))

			await expectEmpty(page, loupe, places)
			await page.screenshot({ path: testInfo.outputPath(`empty-${name}.png`) })
			await press(loupe.getByRole('button', { name: 'Close loupe' }))
			await expect(loupe).toHaveCount(0)
		})
	})
}

test.describe('deleting the last photo', () => {
	test.use(DEVICES.desktop!)

	// spec: LOUPE-002.31
	test('keeps the empty loupe, where the keys decide nothing and Escape closes', async ({ page }) => {
		const loupe = await openAlps(page)
		const places = await boxes(loupe)

		await page.keyboard.press('Delete')
		await page.getByRole('button', { name: 'Move 1 file to trash' }).click()

		await expectEmpty(page, loupe, places)
		for (const key of ['x', 'p', 'ArrowRight', 'Space']) {
			await page.keyboard.press(key)
		}
		await expect(loupe.locator('.loupe-end-card')).toHaveCount(0)
		await page.keyboard.press('Escape')
		await expect(loupe).toHaveCount(0)
	})
})
