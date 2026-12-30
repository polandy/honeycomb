// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CDPSession, Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { BAR_SETTINGS, cullFolder, E2E_SETTINGS, putSettings, resetViewState, writesSettled } from './cull.ts'
import { createFolder, flagsOf, JPEG, upload } from './files.ts'

/** Enough photos that a tile lies under every control of the loupe's bar. */
const PHOTOS = 60
/** The second tap comes this long after the first, in seconds of the input's own clock. */
const DOUBLE_TAP = 0.15
/** A tap this long after the first is no double tap. */
const DELIBERATE = 1
const DEVICES = [
	{ name: 'a phone', viewport: { width: 412, height: 915 }, touch: true, phone: true },
	{ name: 'a tablet in portrait', viewport: { width: 820, height: 1180 }, touch: true, phone: false },
	{ name: 'a tablet in landscape', viewport: { width: 1180, height: 820 }, touch: true, phone: false },
	{ name: 'a desktop with a mouse', viewport: { width: 1440, height: 900 }, touch: false, phone: false },
]
/** How far beside the first finger the second one of a pinch is, and where it starts, in CSS pixels. */
const PINCH_GAP = 150
const PINCH_TOP = 200
interface Point { x: number, y: number }

/** One tap or click at the point, stamped with the input's `time` in seconds, whatever the real time. */
async function tapAt(cdp: CDPSession, { x, y }: Point, time: number, touch: boolean): Promise<void> {
	if (touch) {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: time })
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: time + 0.02 })
		return
	}
	await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, timestamp: time })
	await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, timestamp: time + 0.02 })
}

/** A pinch whose first finger rests at the point while the second one goes down the screen, stamped like `tapAt`. */
async function pinchAt(cdp: CDPSession, { x, y }: Point, time: number): Promise<void> {
	const first = { x, y, id: 0 }
	const second = (travel: number) => ({ x: x > PINCH_GAP ? x - PINCH_GAP : x + PINCH_GAP, y: PINCH_TOP + travel, id: 1 })
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first], timestamp: time })
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, second(0)], timestamp: time + 0.02 })
	for (const [step, travel] of [100, 200, 300, 400].entries()) {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [first, second(travel)], timestamp: time + 0.04 + step * 0.02 })
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: time + 0.14 })
}

/** Three points across the loupe's visible control, so the grid's gaps do not take them all. */
async function pointsOn(control: Locator): Promise<Point[]> {
	const box = (await control.boundingBox())!
	return [0.5, 0.25, 0.75].map((part) => ({ x: Math.round(box.x + box.width * part), y: Math.round(box.y + box.height * part) }))
}

function control(loupe: Locator, name: 'Pick' | 'Reject') {
	return name === 'Pick'
		? loupe.locator('.loupe-edges button, button.pick-toggle').filter({ hasText: 'Pick', visible: true }).first()
		: loupe.locator('.loupe-edges, .loupe-bar').getByRole('button', { name, exact: true }).filter({ visible: true })
}

/** The first of the points a grid tile lies under, and that tile's photo. */
async function tileUnder(page: Page, points: Point[]): Promise<{ point: Point, photo: string }> {
	const labels = await page.evaluate((at) => at.map(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="gridcell"]')?.getAttribute('aria-label') ?? ''), points)
	const found = labels.findIndex((label) => label.startsWith('IMG_'))
	expect(found, `a tile lies under one of ${JSON.stringify(points)}`).toBeGreaterThanOrEqual(0)
	return { point: points[found]!, photo: labels[found]!.split(',')[0]! }
}

for (const device of DEVICES) {
	test.describe(`a double tap on a grid tile on ${device.name}`, () => {
		test.use({ viewport: device.viewport, hasTouch: device.touch, isMobile: device.phone })

		test.afterEach(async ({ page }) => {
			await putSettings(page, E2E_SETTINGS)
		})

		// spec: LOUPE-002.37
		test('opens the loupe and decides nothing, and the next tap on Pick or Reject acts', async ({ page }) => {
			await page.goto('/index.php/apps/honeycomb/')
			await resetViewState(page, true, { gesture_guide_seen: true })
			await putSettings(page, BAR_SETTINGS)
			const folder = `Double ${randomUUID().slice(0, 8)}`
			await createFolder(page, folder)
			await Promise.all(Array.from({ length: PHOTOS }, (_, at) => upload(page, `${folder}/IMG_${String(at + 1).padStart(4, '0')}.jpg`, JPEG)))
			await cullFolder(page, folder)
			const hideTree = page.getByRole('button', { name: 'Hide folder tree' })
			if (await hideTree.isVisible()) {
				await hideTree.click()
				await expect(hideTree).toBeHidden()
			}
			const loupe = page.getByRole('dialog', { name: 'Loupe' })
			const cdp = await page.context().newCDPSession(page)
			const decided: Record<string, string> = {}

			for (const [name, flag] of [['Pick', 'picked'], ['Reject', 'rejected']] as const) {
				await page.getByRole('gridcell').first().click()
				await expect(loupe.locator('[data-painted]')).toBeAttached()
				const points = await pointsOn(control(loupe, name))
				await page.keyboard.press('Escape')
				await expect(loupe).toBeHidden()
				const { point, photo } = await tileUnder(page, points)

				const start = await page.evaluate(() => (performance.timeOrigin + performance.now()) / 1000)
				await tapAt(cdp, point, start, device.touch)
				await expect(loupe.getByRole('heading', { name: photo })).toBeAttached()
				await expect(loupe.locator('[data-painted]')).toBeAttached()
				await tapAt(cdp, point, start + DOUBLE_TAP, device.touch)
				await expect(control(loupe, name)).toHaveAttribute('aria-pressed', 'false')
				await expect(loupe.getByRole('heading', { name: photo })).toBeAttached()

				await tapAt(cdp, point, start + DELIBERATE, device.touch)
				decided[photo] = flag
				await expect(loupe.locator('.loupe-status-line')).toHaveText(`${name === 'Pick' ? 'Picked' : 'Rejected'} ${photo}`)
				await writesSettled(page)
				expect(Object.fromEntries(Object.entries(await flagsOf(page, folder)).filter(([, stored]) => stored !== 'unflagged' && stored !== null))).toEqual(decided)
				await page.keyboard.press('Escape')
				await expect(loupe).toBeHidden()
			}
		})

		if (device.touch) {
			// spec: LOUPE-002.37
			test('swipes nothing when a pinch follows the opening tap at once', async ({ page }) => {
				await page.goto('/index.php/apps/honeycomb/')
				await resetViewState(page, true, { gesture_guide_seen: true })
				await putSettings(page, BAR_SETTINGS)
				const folder = `Pinch ${randomUUID().slice(0, 8)}`
				await createFolder(page, folder)
				await Promise.all([1, 2, 3].map((at) => upload(page, `${folder}/IMG_000${at}.jpg`, JPEG)))
				await cullFolder(page, folder)
				const tile = (await page.getByRole('gridcell').first().boundingBox())!
				const point = { x: Math.round(tile.x + tile.width / 2), y: Math.round(tile.y + tile.height / 2) }
				const loupe = page.getByRole('dialog', { name: 'Loupe' })
				const cdp = await page.context().newCDPSession(page)

				const start = await page.evaluate(() => (performance.timeOrigin + performance.now()) / 1000)
				await tapAt(cdp, point, start, true)
				await expect(loupe.locator('[data-painted]')).toBeAttached()
				await pinchAt(cdp, point, start + DOUBLE_TAP)
				await control(loupe, 'Pick').click()

				await expect(loupe.locator('.loupe-status-line')).toHaveText('Picked IMG_0001')
				await writesSettled(page)
				expect(Object.values(await flagsOf(page, folder)).filter((stored) => stored !== 'unflagged' && stored !== null)).toEqual(['picked'])
			})
		}
	})
}
