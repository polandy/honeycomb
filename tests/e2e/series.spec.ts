// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { compareMeasured, cullFolder, seriesRead, seriesSaved } from './cull.ts'
import { createFolder, JPEG, upload, withCaptureTime } from './files.ts'

const PHONE = { width: 320, height: 640 }
const PHONE_SIDEWAYS = { width: 952, height: 427 }
const DESKTOP = { width: 1440, height: 900 }
// The phone and tablet of the release acceptance run (docs/dev/release-acceptance.md).
const ACCEPTANCE_PHONE = { width: 412, height: 915 }
const ACCEPTANCE_TABLET = { width: 820, height: 1180 }

for (const [held, viewport] of [['upright', PHONE], ['sideways', PHONE_SIDEWAYS]] as const) {
	// spec: SERIES-001.13
	test(`shows the whole label of Pick this, reject the rest and hides the instructions on a phone held ${held}`, async ({ page }) => {
		await page.setViewportSize(viewport)
		await page.goto('/index.php/apps/honeycomb/')
		const folder = `Series ${randomUUID().slice(0, 8)}`
		await createFolder(page, folder)
		await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
		await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:01'))

		await cullFolder(page, folder)
		await expect(page.getByRole('gridcell')).toHaveCount(2)
		await page.keyboard.press('n')

		const button = page.getByRole('dialog', { name: 'Compare series 1 of 1' }).getByRole('button', { name: 'Pick this, reject the rest' })
		await expect(button).toBeInViewport({ ratio: 1 })
		const label = button.locator('.button-vue__text')
		expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
		await expect(page.locator('.series-compare__hint')).toBeHidden()
	})
}

test.describe('on a 390 px touch phone', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

	// spec: SERIES-001.13
	test('shows the whole labels of Compare 2 photos, Skip and Pick this, reject the rest in the bar', async ({ page }, testInfo) => {
		await page.goto('/index.php/apps/honeycomb/')
		const folder = `Series ${randomUUID().slice(0, 8)}`
		await createFolder(page, folder)
		for (const [name, time] of [['IMG_0001', '10:00:00'], ['IMG_0002', '10:00:01'], ['IMG_0003', '12:00:00'], ['IMG_0004', '12:00:01']]) {
			await upload(page, `${folder}/${name}.jpg`, withCaptureTime(JPEG, `2026:11:10 ${time}`))
		}
		await cullFolder(page, folder)
		await expect(page.getByRole('gridcell')).toHaveCount(4)
		await page.getByRole('button', { name: 'More', exact: true }).tap()
		await page.getByRole('button', { name: 'Compare series: 2' }).tap()

		const dialog = page.getByRole('dialog', { name: /^Compare series 1 of 2/ })
		await page.screenshot({ path: testInfo.outputPath('series-bar-390.png'), animations: 'disabled' })
		for (const name of ['Compare 2 photos', 'Skip', 'Pick this, reject the rest']) {
			const button = dialog.getByRole('button', { name })
			await expect(button).toBeInViewport({ ratio: 1 })
			expect(await button.locator('.button-vue__text').evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
		}
	})
})

for (const [device, viewport] of [['phone', ACCEPTANCE_PHONE], ['tablet in portrait', ACCEPTANCE_TABLET]] as const) {
	test.describe(`on a touch ${device}`, () => {
		test.use({ hasTouch: true, isMobile: true, viewport })

		// spec: SERIES-001.6, GRID-001.17
		test('opens Compare series by a tap from the More menu', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			const folder = `Series ${randomUUID().slice(0, 8)}`
			await createFolder(page, folder)
			await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
			await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:01'))

			await cullFolder(page, folder)
			await expect(page.getByRole('gridcell')).toHaveCount(2)
			await page.getByRole('button', { name: 'More', exact: true }).tap()
			await page.getByRole('button', { name: 'Compare series: 1' }).tap()

			await expect(page.getByRole('dialog', { name: /^Compare series 1 of 1/ })).toBeVisible()
		})
	})
}

// spec: SERIES-001.20
test('fills the screen with the compare and keeps the flag buttons level beside a flagged card', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Series ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:01'))

	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(2)
	await page.keyboard.press('n')
	const dialog = page.getByRole('dialog', { name: 'Compare series 1 of 1' })
	await page.keyboard.press('p')
	await expect(dialog.locator('.flag-mark--picked')).toHaveCount(1)

	const tops = async (selector: string) => dialog.locator(selector).evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)))
	expect(new Set(await tops('.flag-buttons')).size).toBe(1)
	await expect(dialog.locator('.pick-rest-button')).toHaveCount(1)
	await compareMeasured(dialog)
	const photo = await dialog.locator('.series-compare__photo img').first().boundingBox()
	expect(photo!.width).toBeGreaterThanOrEqual(DESKTOP.width * 0.4)
	const container = await page.locator('.series-compare-dialog .modal-container').boundingBox()
	expect(container!.width).toBe(DESKTOP.width)
	expect(container!.y + container!.height).toBe(DESKTOP.height)
})

// spec: SERIES-001.4, SERIES-001.21
test('shows a whole burst as one series in a grid that scrolls down to the active card', async ({ page }) => {
	await page.setViewportSize(PHONE)
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Series ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const second of [0, 1, 2, 3, 4, 5]) {
		await upload(page, `${folder}/IMG_000${second}.jpg`, withCaptureTime(JPEG, `2026:11:10 10:00:0${second}`))
	}

	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell').first()).toBeVisible()
	await page.keyboard.press('n')
	const dialog = page.getByRole('dialog', { name: 'Compare series 1 of 1' })
	const cards = dialog.locator('.series-compare__card')
	await expect(cards).toHaveCount(6)

	const grid = dialog.locator('.series-compare')
	expect(await grid.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
	const columns = new Set(await cards.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().left)))).size
	await expect(cards.last()).not.toBeInViewport()
	for (const _ of [1, 2, 3, 4, 5]) {
		await page.keyboard.press('ArrowRight')
	}
	await expect(cards.last().locator('.series-compare__photo')).toHaveAttribute('aria-pressed', 'true')
	await expect(cards.last()).toBeInViewport()
	await page.keyboard.press('ArrowUp')
	await expect(cards.nth(5 - columns).locator('.series-compare__photo')).toHaveAttribute('aria-pressed', 'true')
})

// spec: SERIES-001.23, SERIES-002.1, SERIES-002.9
test('views a card full screen by Enter, its button and a double click, and goes back to the series', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Series ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:01'))

	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(2)
	await page.keyboard.press('n')
	const compare = page.getByRole('dialog', { name: /^Compare series 1 of 1/ })
	const viewer = page.getByRole('dialog', { name: 'Series viewer' })
	await page.keyboard.press('ArrowRight')
	await page.keyboard.press('Enter')
	await expect(viewer.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await viewer.getByRole('button', { name: 'Back to the series' }).click()

	await compare.getByRole('button', { name: 'Photo 1: IMG_0001' }).click()
	await expect(compare.getByRole('button', { name: 'Photo 1: IMG_0001' })).toHaveAttribute('aria-pressed', 'true')
	await expect(viewer).toBeHidden()
	await compare.getByRole('button', { name: 'View photo 2 full screen' }).click()
	await expect(viewer.getByRole('heading', { name: 'IMG_0002' })).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(compare.getByRole('button', { name: 'Photo 2: IMG_0002' })).toHaveAttribute('aria-pressed', 'true')

	await compare.getByRole('button', { name: 'Photo 1: IMG_0001' }).dblclick()
	await expect(viewer.getByRole('heading', { name: 'IMG_0001' })).toBeVisible()
})

// spec: SERIES-005.10, SERIES-005.13
test('removes a photo from the series and dissolves the series from the compare\'s menus, kept after a reload', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Series ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const second of [1, 2, 3]) {
		await upload(page, `${folder}/IMG_000${second}.jpg`, withCaptureTime(JPEG, `2026:11:10 10:00:0${second}`))
	}

	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(3)
	await page.keyboard.press('n')
	const compare = page.getByRole('dialog', { name: /^Compare series 1 of 1/ })
	await compare.getByRole('button', { name: 'Photo 2 menu' }).click()
	const removed = seriesSaved(page)
	await page.getByRole('menuitem', { name: /Remove from this series/ }).click()
	await expect(page.getByText('Removed IMG_0002 from the series')).toBeVisible()
	await expect(compare.locator('.series-compare__card')).toHaveCount(2)
	await removed

	await page.reload()
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(3)
	await seriesRead(page)
	await page.keyboard.press('n')
	await expect(compare.locator('.series-compare__name')).toHaveText(['1 · IMG_0001', '2 · IMG_0003'])
	await compare.getByRole('button', { name: 'Series menu' }).click()
	const dissolved = seriesSaved(page)
	await page.getByRole('menuitem', { name: /Dissolve this series/ }).click()
	await expect(page.getByText('Dissolved the series · 2 photos')).toBeVisible()
	await dissolved

	await page.reload()
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(3)
	await seriesRead(page)
	await page.keyboard.press('n')
	await expect(page.getByText('All series compared')).toBeVisible()
})

// spec: SERIES-005.8
test('merges the series with the next one from the compare\'s menu, kept after a reload', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Series ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	// Two bursts a minute apart: the visual gap of 30 s may not join them once the hashes arrive.
	for (const [shot, time] of [[1, '00:01'], [2, '00:02'], [3, '01:00'], [4, '01:01']] as const) {
		await upload(page, `${folder}/IMG_000${shot}.jpg`, withCaptureTime(JPEG, `2026:11:10 10:${time}`))
	}

	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(4)
	await page.keyboard.press('n')
	await expect(page.getByRole('dialog', { name: /^Compare series 1 of 2/ })).toBeVisible()
	await page.getByRole('button', { name: 'Series menu' }).click()
	await expect(page.getByRole('menuitem', { name: /Merge with the previous series/ })).toBeDisabled()
	const saved = seriesSaved(page)
	await page.getByRole('menuitem', { name: /Merge with the next series/ }).click()
	await expect(page.getByText('Merged 2 series · 4 photos')).toBeVisible()
	const merged = page.getByRole('dialog', { name: /^Compare series 1 of 1/ })
	await expect(merged.locator('.series-compare__card')).toHaveCount(4)
	await saved

	await page.reload()
	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(4)
	await seriesRead(page)
	await page.keyboard.press('n')
	await expect(merged.locator('.series-compare__name')).toHaveText(['1 · IMG_0001', '2 · IMG_0002', '3 · IMG_0003', '4 · IMG_0004'])
})

// spec: SERIES-005.10, SERIES-005.13
test('draws the card menu\'s dots in white on its dark disc, each menu icon in the icon column, and closes only the menu on Escape', async ({ page }) => {
	await page.setViewportSize(DESKTOP)
	await page.emulateMedia({ colorScheme: 'light' })
	await page.goto('/index.php/apps/honeycomb/')
	const folder = `Series ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:00'))
	await upload(page, `${folder}/IMG_0002.jpg`, withCaptureTime(JPEG, '2026:11:10 10:00:01'))

	await cullFolder(page, folder)
	await expect(page.getByRole('gridcell')).toHaveCount(2)
	await page.keyboard.press('n')
	const compare = page.getByRole('dialog', { name: /^Compare series 1 of 1/ })
	const toggle = compare.getByRole('button', { name: 'Photo 1 menu' })
	expect(await toggle.locator('svg').evaluate((element) => getComputedStyle(element).color)).toBe('rgb(255, 255, 255)')

	const area = await page.evaluate(() => parseFloat(getComputedStyle(document.body).getPropertyValue('--default-clickable-area')))
	for (const [menu, label] of [[toggle, /Remove from this series/], [compare.getByRole('button', { name: 'Series menu' }), /Dissolve this series/]] as const) {
		await menu.click()
		// The popover marks its trigger when it is shown, just before its focus trap goes in; an Escape before that leaves a stale trap on top.
		await expect(page.locator('[data-popper-shown]')).toHaveCount(1)
		const item = page.getByRole('menuitem', { name: label })
		const box = (await item.boundingBox())!
		const icon = (await item.locator('svg').boundingBox())!
		expect(Math.round(icon.x + icon.width / 2 - box.x)).toBe(Math.round(area / 2))
		expect(Math.round(icon.y + icon.height / 2 - box.y)).toBe(Math.round(area / 2))
		await page.keyboard.press('Escape')
		await expect(item).toBeHidden()
		await expect(compare).toBeVisible()
		// The menu hides before it hands focus back and unlocks the panel; an Escape before that misses the dialog.
		await expect(menu).toBeFocused()
		await expect(compare.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
	}
	await page.keyboard.press('Escape')
	await expect(compare).toBeHidden()
})
