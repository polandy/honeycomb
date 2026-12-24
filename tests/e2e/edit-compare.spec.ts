// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, viewStateSaved } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { touchTargetFaults } from './touch-targets.ts'
import { press } from './touch.ts'

const PHONE = { width: 360, height: 740 }
const SIZES = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }]
/** The least a channel of the probe pixel changes for one stop of exposure. */
const VISIBLE_CHANGE = 20
/** The one element that scrolls sideways inside Edit: the sheet's tabs, on a phone narrower than all of them. */
const SCROLLS_SIDEWAYS = '.edit-panel__bar, .loupe-filmstrip__strip'

/** The container has no GPU, so Chromium draws WebGL2 in software. */
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

/** Opens Edit on the first photo of a new folder and waits until it draws nothing. */
async function openEdit(page: Page): Promise<Locator> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Compare ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = page.locator('.edit-screen')
	await settled(screen)
	return screen
}

/** Waits until the edit screen draws nothing and loads nothing. */
async function settled(screen: Locator) {
	await expect(screen).toHaveAttribute('data-settled', 'true')
	await expect(screen.getByRole('button', { name: 'Split view' })).not.toHaveAttribute('aria-disabled', 'true')
}

/** The colour the page shows at the share of the element's width, at its middle height. */
async function probe(page: Page, element: Locator, share: number): Promise<number[]> {
	const box = (await element.boundingBox())!
	const png = await page.screenshot({ clip: { x: Math.round(box.x + box.width * share), y: Math.round(box.y + box.height / 2), width: 1, height: 1 } })
	return page.evaluate(async (base64) => {
		const image = new Image()
		image.src = `data:image/png;base64,${base64}`
		await image.decode()
		const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
		context.drawImage(image, 0, 0)
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
	}, png.toString('base64'))
}

const largestChange = (from: number[], to: number[]) => Math.max(...from.map((level, at) => Math.abs(level - to[at]!)))

/** The visible elements that reach past the viewport, those inside a named scroller aside. */
function pastTheEdge(page: Page) {
	return page.evaluate((scrollers) => [...document.querySelectorAll('.edit-screen *')]
		.filter((element) => element.closest(scrollers) === null && getComputedStyle(element).visibility !== 'hidden' && element.getBoundingClientRect().width > 0 && !element.closest('.edit-stage, .hidden-visually'))
		.filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5)
		.map((element) => element.className.toString()), SCROLLS_SIDEWAYS)
}
const scrollsSideways = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth > window.innerWidth)

/** Sets Exposure to +1: 20 steps of 0.05. */
async function raiseExposure(page: Page, screen: Locator) {
	await screen.getByRole('slider', { name: 'Exposure' }).focus()
	for (let step = 0; step < 20; step += 1) {
		await page.keyboard.press('ArrowRight')
	}
	await expect(screen.getByRole('slider', { name: 'Exposure' })).toHaveAttribute('aria-valuetext', '+1.00')
	await settled(screen)
}

// spec: EDIT-004.15, EDIT-004.16
test('the split shows the unedited pixel left and the edited one right, and Y shows the unedited one on both sides', async ({ page }) => {
	const screen = await openEdit(page)
	const photo = screen.getByRole('img', { name: 'IMG_0001' })
	const unedited = await probe(page, photo, 0.25)
	const uneditedRight = await probe(page, photo, 0.75)

	await raiseExposure(page, screen)
	const edited = await probe(page, photo, 0.25)
	const editedRight = await probe(page, photo, 0.75)
	expect(largestChange(unedited, edited)).toBeGreaterThan(VISIBLE_CHANGE)

	await screen.getByRole('button', { name: 'Split view' }).click()
	await page.mouse.move(0, 0)
	await settled(screen)
	expect(largestChange(await probe(page, photo, 0.25), unedited)).toBeLessThanOrEqual(2)
	expect(largestChange(await probe(page, photo, 0.75), editedRight)).toBeLessThanOrEqual(2)

	await page.keyboard.down('y')
	await settled(screen)
	expect(largestChange(await probe(page, photo, 0.25), unedited)).toBeLessThanOrEqual(2)
	expect(largestChange(await probe(page, photo, 0.75), uneditedRight)).toBeLessThanOrEqual(2)

	await page.keyboard.up('y')
	await settled(screen)
	expect(largestChange(await probe(page, photo, 0.75), editedRight)).toBeLessThanOrEqual(2)
	expect(largestChange(await probe(page, photo, 0.25), unedited)).toBeLessThanOrEqual(2)
})

// spec: EDIT-004.16
test('the split stays left and right on a photo turned in the crop tool, which itself offers neither', async ({ page }) => {
	const screen = await openEdit(page)
	const photo = screen.getByRole('img', { name: 'IMG_0001' })
	const crop = screen.getByRole('button', { name: 'Crop and straighten' })
	await raiseExposure(page, screen)
	const place = await crop.boundingBox()

	await crop.click()
	await expect(screen.getByRole('group', { name: 'Crop frame' })).toBeVisible()
	await expect(screen.getByRole('button', { name: 'Before' })).toHaveCount(0)
	await expect(screen.getByRole('button', { name: 'Split view' })).toHaveCount(0)
	expect(await crop.boundingBox()).toEqual(place)
	await screen.getByRole('button', { name: 'Right', exact: true }).click()
	await screen.getByRole('button', { name: 'Adjust' }).click()
	await page.mouse.move(0, 0)
	await settled(screen)
	const box = (await photo.boundingBox())!
	expect(box.height).toBeGreaterThan(box.width)

	const edited = [await probe(page, photo, 0.25), await probe(page, photo, 0.75)]
	await page.keyboard.down('y')
	await settled(screen)
	const unedited = [await probe(page, photo, 0.25), await probe(page, photo, 0.75)]
	await page.keyboard.up('y')
	expect(largestChange(unedited[0]!, edited[0]!)).toBeGreaterThan(VISIBLE_CHANGE)
	expect(largestChange(unedited[1]!, edited[1]!)).toBeGreaterThan(VISIBLE_CHANGE)

	await screen.getByRole('button', { name: 'Split view' }).click()
	await page.mouse.move(0, 0)
	await settled(screen)
	expect(largestChange(await probe(page, photo, 0.25), unedited[0]!)).toBeLessThanOrEqual(2)
	expect(largestChange(await probe(page, photo, 0.75), edited[1]!)).toBeLessThanOrEqual(2)
})

// spec: EDIT-004.16
test('the divider moves by drag and keys and the split closes with Edit', async ({ page }) => {
	const screen = await openEdit(page)
	await screen.getByRole('button', { name: 'Split view' }).click()
	const divider = screen.getByRole('slider', { name: 'Before and after divider' })
	await expect(divider).toHaveAttribute('aria-valuenow', '50')

	await divider.focus()
	await page.keyboard.press('ArrowRight')
	await expect(divider).toHaveAttribute('aria-valuenow', '52')
	await page.keyboard.press('Shift+ArrowLeft')
	await expect(divider).toHaveAttribute('aria-valuenow', '42')

	await page.keyboard.down('y')
	await expect(screen.locator('.split-handle')).toHaveCSS('opacity', '0')
	await page.keyboard.up('y')
	await expect(screen.locator('.split-handle')).toHaveCSS('opacity', '1')
	await expect(divider).toBeFocused()
	await page.keyboard.press('ArrowLeft')
	await expect(divider).toHaveAttribute('aria-valuenow', '40')
	await page.keyboard.press('ArrowRight')

	const box = (await divider.boundingBox())!
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
	await page.mouse.down()
	await page.mouse.move(box.x + box.width / 2 + 2000, box.y + box.height / 2, { steps: 4 })
	await page.mouse.up()
	await expect(divider).toHaveAttribute('aria-valuenow', '100')

	await screen.getByRole('button', { name: 'Cancel' }).click()
	await page.getByRole('dialog', { name: 'Loupe' }).getByRole('button', { name: 'Edit', exact: true }).click()
	await settled(screen)
	await expect(screen.getByRole('slider', { name: 'Before and after divider' })).toHaveCount(0)
})

test.describe('on a phone', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	// spec: EDIT-004.15
	test('a long press on the photo shows Before until the finger lifts', async ({ page }) => {
		await page.clock.install()
		const screen = await openEdit(page)
		const photo = screen.getByRole('img', { name: 'IMG_0001' })
		const unedited = await probe(page, photo, 0.25)
		await raiseExposure(page, screen)
		const edited = await probe(page, photo, 0.25)

		await press(page, photo, 600, async () => {
			await page.clock.runFor(500)
			await settled(screen)
			expect(largestChange(await probe(page, photo, 0.25), unedited)).toBeLessThanOrEqual(2)
		})
		await settled(screen)
		expect(largestChange(await probe(page, photo, 0.25), edited)).toBeLessThanOrEqual(2)
	})

	test('keeps every control on screen, 44 px for a finger and in place as the states change, at each size', async ({ page }) => {
		const screen = await openEdit(page)
		for (const size of SIZES) {
			await page.setViewportSize(size)
			await settled(screen)
			const before = screen.getByRole('button', { name: 'Before' })
			const split = screen.getByRole('button', { name: 'Split view' })
			const off = [await before.boundingBox(), await split.boundingBox()]
			await split.click()
			await settled(screen)

			expect(await scrollsSideways(page), JSON.stringify(size)).toBe(false)
			expect(await pastTheEdge(page), JSON.stringify(size)).toEqual([])
			expect(await touchTargetFaults(screen), JSON.stringify(size)).toEqual([])
			expect([await before.boundingBox(), await split.boundingBox()], JSON.stringify(size)).toEqual(off)
			await split.click()
			await settled(screen)
		}
	})
})
