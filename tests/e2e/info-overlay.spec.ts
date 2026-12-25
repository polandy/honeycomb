// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CDPSession, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload, withCaptureTime } from './files.ts'
import { touchTargetFaults } from './touch-targets.ts'

const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1440, height: 900 }
/** The sizes both screens are held against, from the smallest phone to the desktop. */
const SIZES = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, DESKTOP]
/** What scrolls sideways by design: the sheet's tabs in Edit and the filmstrip. */
const SCROLLS_SIDEWAYS = '.edit-panel__bar, .loupe-filmstrip__strip'
const LONG_NAME = 'IMG_0002 Holiday in the mountains with the whole family and the dog 2026-09-14'
/** The transform of a photo a pinch made larger than the fit. */
const ZOOMED = /scale\((1\.[2-9]|[2-9])/
const STATES = ['histogram', 'details', 'off'] as const

/** The container has no GPU, so Chromium draws WebGL2 in software. */
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } })

/** Stores the overlay as off; the view state is the admin's, shared by every test. */
async function overlayOff(page: Page) {
	const stored = await page.request.put('/index.php/apps/honeycomb/api/v1/view-state', { data: { viewState: { info_overlay: 'off' } }, headers: await apiHeaders(page) })
	expect(stored.status(), await stored.text()).toBe(200)
}

test.beforeEach(async ({ page }) => {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	await overlayOff(page)
})
test.afterEach(async ({ page }) => overlayOff(page))

/** Culls a new folder of two photos, the second with a long name and only its file time, and opens the loupe on the first. */
async function openTwo(page: Page): Promise<{ loupe: Locator, folder: string }> {
	const folder = `Info ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, withCaptureTime(JPEG, '2026:09:14 18:42:00'))
	await upload(page, `${folder}/${LONG_NAME}.jpg`, JPEG)
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	await expect(loupe.locator('.loupe-stage').getByRole('img', { name: 'IMG_0001' })).toBeVisible()
	return { loupe, folder }
}

const overlayOf = (screen: Locator) => screen.locator('.info-overlay')

/** Steps the overlay and waits until its new state is stored and shows. */
async function step(page: Page, screen: Locator, by: () => Promise<unknown>, to: typeof STATES[number]) {
	const saved = viewStateSaved(page)
	await by()
	await saved
	await (to === 'off' ? expect(overlayOf(screen)).toHaveCount(0) : expect(overlayOf(screen)).toHaveAttribute('data-state', to))
}
const byKey = (page: Page) => () => page.keyboard.press('Shift+I')

/** What the histogram draws, once it is counted. */
async function digestOf(screen: Locator): Promise<string> {
	const canvas = overlayOf(screen).getByRole('img', { name: 'Histogram' })
	await expect(canvas).toHaveAttribute('data-histogram', /^\d+-\d+-\d+$/)
	return (await canvas.getAttribute('data-histogram'))!
}

/** Opens Edit on the shown photo and waits until it is drawn. */
async function openEdit(page: Page, loupe: Locator): Promise<Locator> {
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = page.locator('.edit-screen')
	await settled(screen)
	return screen
}

/** Waits until Edit draws, loads and saves nothing. */
async function settled(screen: Locator) {
	await expect(screen).toHaveAttribute('data-settled', 'true')
	await expect(screen.getByRole('slider').first()).not.toHaveAttribute('aria-disabled', 'true')
}

/** Two fingers above and below the middle of the element, each moved by `travel` away from it, then lifted. */
async function twoFingers(cdp: CDPSession, element: Locator, travel = 0) {
	const box = (await element.boundingBox())!
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
	const at = (apart: number) => [{ x, y: y - 40 - apart, id: 0 }, { x, y: y + 40 + apart, id: 1 }]
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
	for (const share of travel === 0 ? [] : [0.25, 0.5, 1]) {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(travel * share) })
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** How far the page and the elements of the screen reach past its sides. */
function sideways(page: Page, screen: string) {
	return page.evaluate(({ screen, scrolls }) => {
		const root = document.scrollingElement!
		const past = [...document.querySelectorAll(`${screen} *`)].filter((element) => {
			const box = element.getBoundingClientRect()
			return box.width > 0 && getComputedStyle(element).visibility !== 'hidden' && element.closest(scrolls) === null && element.closest('.loupe-stage__track') === null && (box.right > innerWidth + 0.5 || box.left < -0.5)
		})
		return { page: root.scrollWidth - root.clientWidth, past: past.map((element) => `${element.tagName} ${element.className}`) }
	}, { screen, scrolls: SCROLLS_SIDEWAYS })
}

/** The boxes of what must not move when the overlay steps. */
async function boxesOf(screen: Locator, selectors: readonly string[]) {
	return Promise.all(selectors.map((selector) => screen.locator(selector).first().boundingBox()))
}

// spec: EDIT-009.1, EDIT-009.6, EDIT-009.7
test('Shift+I twice shows the details, the next photo shows its own, and they are still on after a reload', async ({ page }) => {
	const { loupe, folder } = await openTwo(page)
	await step(page, loupe, byKey(page), 'histogram')
	const first = await digestOf(loupe)
	expect(first).not.toBe('0-0-0')
	await step(page, loupe, byKey(page), 'details')
	const lines = overlayOf(loupe).locator('p')
	await expect(lines).toHaveText(['1 of 2 | Original', 'IMG_0001', /Sep 14, 2026, \d+:42\sPM/, 'Unflagged'])
	await page.keyboard.press('4')
	await expect(lines.last()).toHaveText(/^Unflagged\s*·\s*★★★★4 stars$/)
	await expect(lines.last().getByText('★★★★', { exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)')
	await writesSettled(page)

	await page.keyboard.press('ArrowRight')
	await expect(lines).toHaveText(['2 of 2 | Original', LONG_NAME, /^Nov 1[45], 2023/, 'Unflagged'])

	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	await expect(overlayOf(loupe)).toHaveAttribute('data-state', 'details')
	await expect(lines.nth(1)).toHaveText('IMG_0001')
})

// spec: EDIT-009.2
test('the button steps the overlay and shows that it is on, and keeps the focus', async ({ page }) => {
	const { loupe } = await openTwo(page)
	const button = loupe.getByRole('button', { name: 'Photo info overlay' })
	await expect(button).toHaveAttribute('aria-pressed', 'false')
	for (const state of STATES) {
		await step(page, loupe, () => button.click(), state)
		await expect(button).toHaveAttribute('aria-pressed', String(state !== 'off'))
		await expect(button).toBeFocused()
	}
})

// spec: EDIT-009.4, EDIT-009.8
test('in Edit the histogram follows an Exposure drag and shows the original while Before is held', async ({ page }) => {
	const { loupe } = await openTwo(page)
	const screen = await openEdit(page, loupe)
	await step(page, screen, byKey(page), 'histogram')
	const original = await digestOf(screen)

	const slider = (await screen.getByRole('slider', { name: 'Exposure' }).boundingBox())!
	const y = slider.y + slider.height / 2
	await page.mouse.move(slider.x + slider.width / 2, y)
	await page.mouse.down()
	await page.mouse.move(slider.x + slider.width * 0.7, y, { steps: 4 })
	await page.mouse.up()
	await settled(screen)
	const edited = await digestOf(screen)
	expect(edited).not.toBe(original)

	await page.keyboard.down('y')
	await expect(overlayOf(screen).locator('canvas')).toHaveAttribute('data-histogram', original)
	await page.keyboard.up('y')
	await expect(overlayOf(screen).locator('canvas')).toHaveAttribute('data-histogram', edited)

	await screen.getByRole('button', { name: 'Split view' }).click()
	const before = screen.locator('.split-handle__label--before')
	const photo = (await screen.locator('.edit-stage__photo').boundingBox())!
	const low = (await before.boundingBox())!
	expect(low.y).toBeGreaterThan(photo.y + photo.height / 2)
	expect(low.y + low.height).toBeLessThanOrEqual(photo.y + photo.height)
	await step(page, screen, byKey(page), 'details')
	await expect(overlayOf(screen).locator('p').first()).toHaveText('1 of 2 | Edited')
	await step(page, screen, byKey(page), 'off')
	expect((await before.boundingBox())!.y).toBeLessThan(photo.y + photo.height / 2)
})

test.describe('with a finger at 360 px', () => {
	test.use({ viewport: PHONE, hasTouch: true })

	// spec: EDIT-009.3, EDIT-009.8
	test('a two-finger tap steps the overlay in the loupe and in Edit, and a pinch zooms and leaves it', async ({ page }) => {
		const { loupe } = await openTwo(page)
		const cdp = await page.context().newCDPSession(page)
		const stage = loupe.locator('.loupe-stage')
		await step(page, loupe, () => twoFingers(cdp, stage), 'histogram')
		const image = stage.getByRole('img', { name: 'IMG_0001' })
		await twoFingers(cdp, stage, 60)
		await expect(image).toHaveAttribute('style', ZOOMED)
		await expect(overlayOf(loupe)).toHaveAttribute('data-state', 'histogram')

		const screen = await openEdit(page, loupe)
		const editStage = screen.locator('.edit-stage')
		await step(page, screen, () => twoFingers(cdp, editStage), 'details')
		const canvas = screen.locator('.edit-stage__photo')
		await twoFingers(cdp, editStage, 60)
		await expect(canvas).toHaveAttribute('style', ZOOMED)
		await expect(overlayOf(screen)).toHaveAttribute('data-state', 'details')
	})

	// spec: EDIT-005.9
	test('in the crop tool a two-finger tap leaves the overlay and the pinch after it zooms', async ({ page }) => {
		const { loupe } = await openTwo(page)
		const screen = await openEdit(page, loupe)
		await step(page, screen, byKey(page), 'histogram')
		await screen.getByRole('tab', { name: 'Crop' }).click()
		await expect(screen.locator('.crop-overlay')).toBeVisible()
		await expect(screen).toHaveAttribute('data-settled', 'true')
		const cdp = await page.context().newCDPSession(page)
		const stage = screen.locator('.edit-stage')
		const canvas = screen.locator('.edit-stage__photo')

		await twoFingers(cdp, stage)
		await twoFingers(cdp, stage, 60)
		await expect(canvas).toHaveAttribute('style', ZOOMED)
		await expect(overlayOf(screen)).toHaveAttribute('data-state', 'histogram')
	})

	// spec: EDIT-009.2
	test('the entry in the More menu steps the overlay, in the loupe and in Edit', async ({ page }) => {
		const { loupe } = await openTwo(page)
		const byMenu = async (screen: Locator, to: typeof STATES[number]) => {
			await expect(screen.getByRole('button', { name: 'Photo info overlay' })).toHaveCount(0)
			await step(page, screen, async () => {
				await screen.getByRole('button', { name: 'More', exact: true }).click()
				await page.getByRole('menuitem', { name: 'Photo info overlay' }).click()
			}, to)
		}
		await byMenu(loupe, 'histogram')
		await byMenu(await openEdit(page, loupe), 'details')
	})
})

for (const viewport of SIZES) {
	test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
		test.use({ viewport, hasTouch: true })

		// spec: EDIT-009.2, EDIT-009.8
		test('the overlay lies inside the photo area, moves nothing and scrolls nothing, in the loupe and in Edit', async ({ page }) => {
			const { loupe } = await openTwo(page)
			await page.keyboard.press('ArrowRight')
			await expect(loupe.locator('.loupe-stage').getByRole('img', { name: LONG_NAME })).toBeVisible()
			const visit = async (screen: Locator, selector: string, stage: string, still: readonly string[]) => {
				const before = await boxesOf(screen, still)
				for (const state of STATES) {
					await step(page, screen, byKey(page), state)
					expect(await boxesOf(screen, still), `${selector} ${state}`).toEqual(before)
					expect(await sideways(page, selector), `${selector} ${state}`).toEqual({ page: 0, past: [] })
					if (state !== 'off') {
						const [overlay, area] = [(await overlayOf(screen).boundingBox())!, (await screen.locator(stage).boundingBox())!]
						expect(overlay.x).toBeGreaterThanOrEqual(area.x)
						expect(overlay.y).toBeGreaterThanOrEqual(area.y)
						expect(overlay.x + overlay.width).toBeLessThanOrEqual(area.x + area.width)
						expect(overlay.y).toBeLessThan(area.y + area.height / 3)
						if (state === 'histogram') {
							expect([overlay.width, overlay.height]).toEqual(viewport.width < 900 ? [148, 84] : [200, 112])
						}
					}
				}
			}
			await visit(loupe, '.photo-loupe', '.loupe-stage', ['.loupe-title-row', '.loupe-title-row__status', '.loupe-title-row__name', '.loupe-stage', '.loupe-stage__slide img'])
			// The look-alike chip on the phone's status line is 28 px high by its own spec (LOUPE-001.44).
			expect((await touchTargetFaults(loupe.locator('.loupe-title-row'))).filter((fault) => !/copies (and|or) similar/i.test(fault))).toEqual([])

			const screen = await openEdit(page, loupe)
			await visit(screen, '.edit-screen', '.edit-stage', ['.edit-title-row', '.edit-stage', '.edit-stage__photo', '.edit-title-row__done'])
			expect(await touchTargetFaults(screen.locator('.edit-title-row'))).toEqual([])
		})
	})
}
