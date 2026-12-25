// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, openFolderPicker, resetViewState, writesSettled } from './cull.ts'
import { createFolder, flagsOf, JPEG, upload } from './files.ts'
import { press } from './touch.ts'

const NAMES = ['IMG_0001', 'IMG_0002']
const LONG_PRESS_MS = 500
const STAY_MS = 1500
const HOVER_MS = 400
const TOUCH_SCREENS = { phone: { width: 360, height: 740 }, tablet: { width: 744, height: 1133 } }
const SCREENS = [{ width: 360, height: 740 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, { width: 1440, height: 900 }]

/** Culls a new folder of two photos. */
async function openFolder(page: Page) {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Tips ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const name of NAMES) {
		await upload(page, `${folder}/${name}.jpg`, JPEG)
	}
	await cullFolder(page, folder)
	return folder
}

/** Opens the first photo in the loupe and dismisses the guide. */
async function openLoupe(page: Page) {
	await page.getByRole('gridcell', { name: /IMG_0001/ }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await expect(loupe.getByRole('heading', { name: 'IMG_0001' })).toBeAttached()
	return loupe
}

/** Expects the bubble inside the screen, drawn on top of all else, and no sideways scroll. */
async function expectOnTop(page: Page, bubble: Locator) {
	const { box, onTop, scrolls } = await bubble.evaluate((element) => {
		const rect = element.getBoundingClientRect()
		// The bubble takes no pointer, so the hit test needs it to for a moment.
		element.style.pointerEvents = 'auto'
		const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
		element.style.pointerEvents = ''
		return { box: { left: rect.left, top: rect.top, right: rect.right - innerWidth, bottom: rect.bottom - innerHeight }, onTop: hit !== null && element.contains(hit), scrolls: document.scrollingElement!.scrollWidth > innerWidth }
	})
	expect(box.left).toBeGreaterThanOrEqual(0)
	expect(box.top).toBeGreaterThanOrEqual(0)
	expect(box.right).toBeLessThanOrEqual(0)
	expect(box.bottom).toBeLessThanOrEqual(0)
	expect({ onTop, scrolls }).toEqual({ onTop: true, scrolls: false })
}

for (const [device, viewport] of Object.entries(TOUCH_SCREENS)) {
	test.describe(`by touch on a ${device}`, () => {
		test.use({ hasTouch: true, viewport })

		// spec: APP-002.3, APP-002.12
		test('shows the name of the info button on a long press, and opens the sheet on the next tap', async ({ page }) => {
			await page.clock.install()
			await openFolder(page)
			const loupe = await openLoupe(page)
			const info = loupe.getByRole('button', { name: 'Toggle info panel' })
			const bubble = page.getByRole('tooltip')
			const before = await info.boundingBox()

			await press(page, info, LONG_PRESS_MS)
			await expect(bubble).toContainText('Info panel')
			await expectOnTop(page, bubble)
			await expect(info).toHaveAttribute('aria-pressed', 'false')
			// The lifted button eases back from its pressed look first.
			await expect(info).toHaveCSS('scale', 'none')
			await expect(info).toHaveCSS('transform', 'none')
			expect(await info.boundingBox()).toEqual(before)
			await page.clock.runFor(STAY_MS)
			await expect(bubble).toBeHidden()
			await info.tap()

			await expect(info).toHaveAttribute('aria-pressed', 'true')
		})

		// spec: APP-002.12, APP-002.16
		test('shows above Choose folders, a sheet on the phone and a dialog on the tablet, which stays open', async ({ page }) => {
			await page.clock.install()
			await page.goto('/index.php/apps/honeycomb/')
			const picker = await openFolderPicker(page)
			const cancel = picker.getByRole('button', { name: 'Cancel' })
			const bubble = page.getByRole('tooltip')
			// The panel holds the focus once its fade-in has ended.
			await expect(picker.locator(':focus')).toHaveCount(1)

			await press(page, cancel, LONG_PRESS_MS)
			await expect(bubble).toContainText('Cancel')
			await expectOnTop(page, bubble)
			await page.clock.runFor(STAY_MS)
			await expect(bubble).toBeHidden()
			await expect(picker).toBeVisible()
			await cancel.tap()

			await expect(picker).toBeHidden()
		})

		// spec: APP-002.10
		test('picks by one slow press on Pick', async ({ page }) => {
			await page.clock.install()
			const folder = await openFolder(page)
			const loupe = await openLoupe(page)

			await press(page, loupe.getByRole('button', { name: 'Pick', exact: true }), LONG_PRESS_MS + 200)

			await writesSettled(page)
			// The second photo is seen by then, or not yet, but never decided.
			await expect(loupe.getByRole('heading', { name: 'IMG_0002' })).toBeAttached()
			const flags = await flagsOf(page, folder)
			expect(flags.IMG_0001).toBe('picked')
			expect([null, 'unflagged']).toContain(flags.IMG_0002)
		})
	})
}

// spec: APP-002.2, APP-002.5, APP-002.16
test('shows above a dialog on Tab, and Escape hides it before the dialog', async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	const picker = await openFolderPicker(page)
	const bubble = page.getByRole('tooltip')
	await expect(picker.getByRole('switch', { name: /Include subfolders/ })).toBeFocused()

	// The blocked button keeps its place as the last tab stop (APP-002.14).
	const choose = picker.getByRole('button', { name: 'Choose', exact: true })
	await expect(choose).toHaveAttribute('aria-disabled', 'true')
	for (const target of [picker.locator('.modal-container__close'), choose]) {
		await page.keyboard.press('Shift+Tab')
		await expect(target).toBeFocused()
	}
	await expect(bubble).toContainText('Choose: ')
	await expectOnTop(page, bubble)
	await page.keyboard.press('Escape')
	await expect(bubble).toBeHidden()
	await expect(picker).toBeVisible()
	await page.keyboard.press('Escape')

	await expect(picker).toBeHidden()
})

/** Marks the visible controls of `scope` nearest to each edge of the screen and returns the edges. */
function markEdges(scope: Locator) {
	return scope.evaluate((root) => {
		const boxes = [...root.querySelectorAll('[data-tip]')].map((element) => ({ element, box: element.getBoundingClientRect() }))
			.filter(({ element, box }) => box.width > 0 && element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)))
		const nearest = (distance: (box: DOMRect) => number) => boxes.reduce((best, each) => distance(each.box) < distance(best.box) ? each : best).element
		const edges = { left: nearest((box) => box.left), top: nearest((box) => box.top), right: nearest((box) => -box.right), bottom: nearest((box) => -box.bottom) }
		root.querySelectorAll('[data-test-edge]').forEach((element) => element.removeAttribute('data-test-edge'))
		Object.entries(edges).forEach(([edge, element]) => element.setAttribute('data-test-edge', `${element.getAttribute('data-test-edge') ?? ''} ${edge}`.trim()))
		return Object.keys(edges)
	})
}

for (const viewport of SCREENS) {
	// spec: APP-002.6
	test(`stays inside a screen of ${viewport.width}x${viewport.height} at each of its edges`, async ({ page }) => {
		await page.setViewportSize(viewport)
		await page.clock.install()
		await openFolder(page)
		const loupe = await openLoupe(page)
		const bubble = page.getByRole('tooltip')

		for (const edge of await markEdges(loupe)) {
			const control = loupe.locator(`[data-test-edge~="${edge}"]`)
			const before = await control.boundingBox()
			await control.hover()
			await page.clock.runFor(HOVER_MS)
			await expect(bubble).toContainText((await control.getAttribute('data-tip'))!)
			await expectOnTop(page, bubble)
			expect(await control.boundingBox()).toEqual(before)
		}
	})
}
