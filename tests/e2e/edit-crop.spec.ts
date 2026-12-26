// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { ADMIN } from './admin.ts'
import { cullFolder, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { apiHeaders, createFolder, JPEG, upload } from './files.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'

/** The photo's size (tests/fixtures/images/landscape-600x400.jpg). */
const PHOTO = { width: 600, height: 400 }
const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1440, height: 900 }
const SIZES = [PHONE, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, DESKTOP]
/** The strip at the screen edge where a phone's browser takes a swipe. */
const EDGE_SWIPE = 16
const RADIANS = Math.PI / 180
/** What scrolls sideways: the sheet's tabs and the aspect chips, both wider than a phone, and the filmstrip. */
const SCROLLS_SIDEWAYS = '.edit-panel__bar, .crop-tools__chips, .loupe-filmstrip__strip'
/** A portrait crop of the landscape photo, so a turn shows in the frame's shape. */
const CROPPED = Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:Version="17.0" crs:ProcessVersion="15.4" crs:HasSettings="True" crs:HasCrop="True" crs:CropLeft="0.1" crs:CropTop="0" crs:CropRight="0.5" crs:CropBottom="1" crs:CropAngle="0"/></rdf:RDF></x:xmpmeta>')

test.use({ launchOptions: SOFTWARE_WEBGL })

/** Waits until the screen draws nothing, loads nothing and saves nothing. */
const settled = (screen: Locator) => expect(screen).toHaveAttribute('data-settled', 'true')

/** Opens the crop tool on the only photo of a new folder, with the sidecar if given; the folder's name comes with it. */
async function openCrop(page: Page, sidecar?: Buffer): Promise<{ screen: Locator, loupe: Locator, folder: string }> {
	await page.goto('/index.php/apps/honeycomb/')
	await resetViewState(page)
	const folder = `Crop ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	await upload(page, `${folder}/IMG_0001.jpg`, JPEG)
	if (sidecar) {
		await upload(page, `${folder}/IMG_0001.jpg.xmp`, sidecar)
	}
	await cullFolder(page, folder)
	await page.getByRole('gridcell', { name: /^IMG_0001, / }).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	const saved = viewStateSaved(page)
	await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
	await saved
	return { screen: await cropTool(page, loupe), loupe, folder }
}

/** Opens Edit from the loupe and its crop tool. */
async function cropTool(page: Page, loupe: Locator): Promise<Locator> {
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = page.locator('.edit-screen')
	await settled(screen)
	// Off the control that now lies under the mouse, whose tooltip would cover the next one.
	await page.mouse.move(1, 1)
	const tab = screen.getByRole('tab', { name: /^Crop/ })
	await (await tab.count() > 0 ? tab : screen.getByRole('button', { name: 'Crop and straighten' })).click()
	await expect(screen.getByRole('group', { name: 'Crop frame' })).toBeVisible()
	await settled(screen)
	return screen
}

const frameOf = async (screen: Locator) => (await screen.locator('.crop-overlay__frame').boundingBox())!
const aspectOf = ({ width, height }: { width: number, height: number }) => width / height

/** Drags the middle of the element by the way, with a finger or with the mouse. */
async function drag(page: Page, element: Locator, x: number, y: number, isTouch: boolean) {
	const box = (await element.boundingBox())!
	const [startX, startY] = [box.x + box.width / 2, box.y + box.height / 2]
	const way = [0, 0.1, 0.5, 1].map((share) => ({ x: startX + x * share, y: startY + y * share }))
	if (!isTouch) {
		await page.mouse.move(startX, startY)
		await page.mouse.down()
		for (const point of way) {
			await page.mouse.move(point.x, point.y)
		}
		await page.mouse.up()
		return
	}
	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [way[0]!] })
	for (const point of way.slice(1)) {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** The properties of the photo's sidecar with the prefix, by name. */
async function saved(page: Page, folder: string, prefix: 'crs' | 'tiff'): Promise<Record<string, string>> {
	return Object.fromEntries([...(await sidecarText(page, folder)).matchAll(new RegExp(`(?<!/)${prefix}:(\\w+)(?:="|>)([^"<]*)`, 'g'))].map(([, name, value]) => [name, value]))
}

/** The text of the photo's sidecar. */
async function sidecarText(page: Page, folder: string): Promise<string> {
	const sidecar = await page.request.get(`/remote.php/dav/files/${ADMIN.username}/${folder}/IMG_0001.jpg.xmp`, { headers: await apiHeaders(page) })
	expect(sidecar.status()).toBe(200)
	return sidecar.text()
}

/** The frame the crop of a sidecar describes, by the convention of docs/dev/06-xmp-interop.md. */
function savedFrame(crs: Record<string, string>) {
	const [left, top, right, bottom, angle] = ['CropLeft', 'CropTop', 'CropRight', 'CropBottom', 'CropAngle'].map((name) => Number(crs[name])) as [number, number, number, number, number]
	const [dx, dy] = [(right - left) * PHOTO.width, (bottom - top) * PHOTO.height]
	const [cos, sin] = [Math.cos(angle * RADIANS), Math.sin(angle * RADIANS)]
	return { width: cos * dx + sin * dy, height: cos * dy - sin * dx, angle, left, top, right, bottom }
}

/** Saves and waits for the loupe with the edited photo. */
async function done(page: Page, screen: Locator, loupe: Locator) {
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
	await writesSettled(page)
	await expect(loupe.locator('canvas[data-painted=true]').first()).toBeVisible()
}

for (const viewport of [DESKTOP, PHONE]) {
	const isTouch = viewport === PHONE
	test.describe(`at ${viewport.width} px${isTouch ? ' with a finger' : ''}`, () => {
		test.use({ viewport, hasTouch: isTouch })

		// spec: EDIT-005.1, EDIT-005.4, EDIT-005.7
		test('a dragged corner and a straightened angle are saved by Done, and the loupe shows the cropped shape', async ({ page }) => {
			const { screen, loupe, folder } = await openCrop(page)
			const whole = await frameOf(screen)

			await drag(page, screen.getByRole('button', { name: 'Bottom right corner' }), -whole.width / 2, -whole.height / 8, isTouch)
			await settled(screen)
			const dragged = await frameOf(screen)
			expect(dragged.width).toBeLessThan(whole.width * 0.7)
			expect([dragged.x, dragged.y]).toEqual([whole.x, whole.y])
			const slider = screen.getByRole('slider', { name: 'Straighten' })
			await drag(page, slider, 40, 0, isTouch)
			await settled(screen)
			const angle = Number((await slider.getAttribute('aria-valuetext'))!.replace(/[+°]/g, ''))
			expect(angle).toBeGreaterThan(0)
			const frame = await frameOf(screen)
			expect(aspectOf(frame)).toBeCloseTo(aspectOf(dragged), 1)
			await done(page, screen, loupe)

			const crs = await saved(page, folder, 'crs')
			const stored = savedFrame(crs)
			expect(crs.HasCrop).toBe('True')
			expect(stored.angle).toBe(angle)
			expect(Math.min(stored.left, stored.top, 1 - stored.right, 1 - stored.bottom)).toBeGreaterThanOrEqual(0)
			expect(aspectOf(stored)).toBeCloseTo(aspectOf(frame), 1)
			expect(aspectOf((await loupe.locator('canvas[data-painted=true]').first().boundingBox())!)).toBeCloseTo(aspectOf(stored), 1)
		})
	})
}

// spec: EDIT-001.12, EDIT-004.13, EDIT-005.5
test('a turn and a flip are saved as the orientation, no crop value changes, and undo gives the sidecar its bytes back', async ({ page }) => {
	const { screen, loupe, folder } = await openCrop(page, CROPPED)
	const crs = await saved(page, folder, 'crs')
	const before = await frameOf(screen)
	expect(aspectOf(before)).toBeCloseTo(0.4 * PHOTO.width / PHOTO.height, 1)
	await screen.getByRole('button', { name: 'Right', exact: true }).click()
	await screen.getByRole('button', { name: 'Flip' }).click()
	await settled(screen)
	expect(aspectOf(await frameOf(screen))).toBeCloseTo(1 / aspectOf(before), 1)
	await done(page, screen, loupe)

	// 1 turned right is 6, and 6 mirrored left to right is 5.
	expect((await saved(page, folder, 'tiff')).Orientation).toBe('5')
	expect(await saved(page, folder, 'crs')).toEqual(crs)

	await page.keyboard.press('Control+z')
	await writesSettled(page)
	expect(await sidecarText(page, folder)).toBe(CROPPED.toString())
})

for (const viewport of SIZES) {
	test.describe(`the crop tool at ${viewport.width} × ${viewport.height}`, () => {
		const isTouch = viewport.width < DESKTOP.width
		test.use({ viewport, hasTouch: isTouch })

		// spec: EDIT-005.8
		test('never scrolls sideways, keeps its targets in reach and moves nothing when a value changes', async ({ page }) => {
			const { screen } = await openCrop(page)
			/** The boxes of the title row, the tabs and the crop tools. */
			const boxes = () => screen.locator('.edit-title-row button, .edit-panel__bar button, .crop-tools button, .crop-tools .edit-slider').evaluateAll((elements) => elements.map((element) => {
				const { x, y, width, height } = element.getBoundingClientRect()
				return [x, y, width, height].map(Math.round)
			}))
			const before = await boxes()

			expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth)).toBe(true)
			expect(await page.evaluate((scrollers) => [...document.querySelectorAll('.edit-screen *')]
				.filter((element) => element.closest(`${scrollers}, .crop-overlay__shade, .edit-stage__photo, .hidden-visually`) === null && getComputedStyle(element).visibility !== 'hidden')
				.map((element) => ({ name: element.className.toString(), box: element.getBoundingClientRect() }))
				.filter(({ box }) => box.width > 0 && (box.right > innerWidth + 0.5 || box.left < -0.5))
				.map(({ name }) => name), SCROLLS_SIDEWAYS)).toEqual([])
			expect(await screen.locator('.edit-panel__body').evaluate((body) => body.scrollHeight - body.clientHeight)).toBe(0)
			const handles = screen.locator('.crop-overlay__handle')
			await expect(handles).toHaveCount(8)
			for (const handle of await handles.all()) {
				const box = (await handle.boundingBox())!
				expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
				expect(box.x).toBeGreaterThanOrEqual(EDGE_SWIPE - 0.5)
				expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - EDGE_SWIPE + 0.5)
			}

			const slider = screen.getByRole('slider', { name: 'Straighten' })
			await slider.focus()
			await page.keyboard.press('End')
			await expect(slider).toHaveAttribute('aria-valuetext', '+45.0°')
			await settled(screen)
			expect(await boxes()).toEqual(before)
			await page.keyboard.press('Control+z')
			await expect(slider).toHaveAttribute('aria-valuetext', '0°')
			if (isTouch) {
				expect(await touchTargetFaults(screen)).toEqual([])
			}
		})
	})
}

for (const width of [1194, 1280, 1440, 1920]) {
	test.describe(`the aspect chips in the ${width} px side panel`, () => {
		test.use({ viewport: { width, height: width === 1194 ? 834 : 900 } })

		// spec: EDIT-005.10
		test('all lie inside the panel without scrolling', async ({ page }, testInfo) => {
			const { screen } = await openCrop(page)
			const row = screen.locator('.crop-tools__chips')
			const panel = (await screen.locator('.edit-panel').boundingBox())!
			const chips = screen.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio')
			await expect(chips).toHaveCount(6)
			for (const chip of await chips.all()) {
				const box = (await chip.boundingBox())!
				expect(box.x).toBeGreaterThanOrEqual(panel.x)
				expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width)
			}
			expect(await row.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
			for (const scheme of ['light', 'dark'] as const) {
				await page.emulateMedia({ colorScheme: scheme })
				await page.screenshot({ path: testInfo.outputPath(`crop-${width}-${scheme}.png`) })
			}
		})
	})
}
