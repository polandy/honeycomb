// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Locator, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { cullFolder, resetViewState, viewStateSaved, writesSettled } from './cull.ts'
import { createFolder, JPEG, upload } from './files.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'
import { touchTargetFaults } from './touch-targets.ts'

const DESKTOP = { width: 1440, height: 900 }
/** The sizes every touched screen is held against, from the smallest phone to the desktop. */
const SIZES = [{ width: 360, height: 740 }, { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 427, height: 900 }, { width: 744, height: 1133 }, { width: 1194, height: 834 }, DESKTOP]
/** The least a channel of the probe pixel changes for one stop of exposure. */
const VISIBLE_CHANGE = 20
const MIN_TARGET_PX = 44
/** The one element that scrolls sideways: the filmstrip. */
const SCROLLS_SIDEWAYS = '.loupe-filmstrip__strip'

test.use({ launchOptions: SOFTWARE_WEBGL })

/** A sidecar with the edit properties. */
const sidecar = (properties: string) => Buffer.from(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:HasSettings="True" ${properties}/></rdf:RDF></x:xmpmeta>`)
const BRIGHT = sidecar('crs:Exposure2012="+1.50"')
const DARK = sidecar('crs:Exposure2012="-2.00"')
/** The middle 400 × 400 pixels of the 600 × 400 photo. */
const BRIGHT_SQUARE = sidecar('crs:Exposure2012="+1.50" crs:HasCrop="True" crs:CropLeft="0.166667" crs:CropRight="0.833333" crs:CropTop="0" crs:CropBottom="1" crs:CropAngle="0"')

/** Gives the blank page the session's CSRF token, so a test seeds its photos without loading the app for it. */
async function takeToken(page: Page) {
	const { token } = await (await page.request.get('/index.php/csrftoken')).json() as { token: string }
	await page.evaluate((value) => document.head.setAttribute('data-requesttoken', value), token)
}

/** Culls a new folder of photos, each beside its sidecar where it has one. */
async function cull(page: Page, sidecars: readonly (Buffer | null)[]): Promise<string> {
	await takeToken(page)
	await resetViewState(page)
	const folder = `Thumbs ${randomUUID().slice(0, 8)}`
	await createFolder(page, folder)
	for (const [at, bytes] of sidecars.entries()) {
		const name = `IMG_${String(at + 1).padStart(4, '0')}.jpg`
		await upload(page, `${folder}/${name}`, JPEG)
		if (bytes !== null) {
			await upload(page, `${folder}/${name}.xmp`, bytes)
		}
	}
	await cullFolder(page, folder)
	return folder
}

const tile = (page: Page, at: number) => page.getByRole('gridcell', { name: new RegExp(`^IMG_000${at}, `) })
const mark = (scope: Locator) => scope.getByRole('img', { name: 'Edited' })
/** The thumbnail of the photo in the filmstrip of the shown screen; the mark's name is the button's own. */
const stripPhoto = (page: Page, at: number) => page.getByRole('dialog', { name: 'Loupe' }).getByRole('navigation', { name: 'Filmstrip' }).getByRole('button', { name: new RegExp(`^IMG_000${at}`) })

/** Waits until the thumbnail shows the render of its edit, and gives the key. */
async function settledKey(scope: Locator): Promise<string> {
	const thumb = scope.locator('.edited-thumb')
	await expect(thumb).toHaveAttribute('data-settled', 'true')
	return (await thumb.getAttribute('data-edit-key'))!
}

/** Waits until the thumbnail is the plain preview. */
async function plain(scope: Locator) {
	await expect(scope.locator('img')).toHaveJSProperty('complete', true)
	await expect(scope.locator('.edited-thumb')).toHaveCount(0)
}

/** The colour of the thumbnail's own picture in its middle, whatever lies over it; read in memory, as a first read from the GPU stops the page. */
async function probe(scope: Locator): Promise<number[]> {
	return scope.locator('img').first().evaluate(async (element) => {
		const image = element as HTMLImageElement
		await image.decode()
		const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!
		context.drawImage(image, image.naturalWidth / 2, image.naturalHeight / 2, 1, 1, 0, 0, 1, 1)
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
	})
}

/** The width over the height of the thumbnail's own picture. */
const shapeOf = (scope: Locator) => scope.locator('img').first().evaluate((image) => (image as HTMLImageElement).naturalWidth / (image as HTMLImageElement).naturalHeight)
const largestChange = (from: number[], to: number[]) => Math.max(...from.map((level, at) => Math.abs(level - to[at]!)))

/** Opens the loupe on the photo and closes its guide. */
async function openLoupe(page: Page, at: number, isGuided = true): Promise<Locator> {
	await tile(page, at).click()
	const loupe = page.getByRole('dialog', { name: 'Loupe' })
	if (isGuided) {
		const saved = viewStateSaved(page)
		await loupe.getByRole('dialog', { name: 'How to cull' }).getByRole('button', { name: 'Got it' }).click()
		await saved
	}
	await expect(loupe.locator('.loupe-stage').getByRole('img', { name: `IMG_000${at}` })).toBeVisible()
	return loupe
}

/** Opens Edit, runs the change and taps Done. */
async function edit(page: Page, loupe: Locator, change: (screen: Locator) => Promise<void>) {
	await loupe.getByRole('button', { name: 'Edit', exact: true }).click()
	const screen = page.locator('.edit-screen')
	await expect(screen).toHaveAttribute('data-settled', 'true')
	await screen.locator('.edit-stage').hover()
	await change(screen)
	await expect(screen).toHaveAttribute('data-settled', 'true')
	await screen.getByRole('button', { name: 'Done' }).click()
	await expect(screen).toBeHidden()
}

/** Moves the exposure down by the keyboard, ten steps at a time. */
async function darken(screen: Locator) {
	const slider = screen.getByRole('slider', { name: 'Exposure' })
	await slider.focus()
	for (let step = 0; step < 4; step += 1) {
		await slider.press('PageDown')
	}
	await expect(slider).not.toHaveAttribute('aria-valuetext', '0')
}

/** Counts the WebGL contexts the page asks for; `isMissing` gives none, as an old device does. */
async function watchWebGl(page: Page, isMissing = false) {
	await page.addInitScript((missing) => {
		const getContext = HTMLCanvasElement.prototype.getContext
		HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
			if (kind.startsWith('webgl')) {
				const page = document.documentElement.dataset
				page.webglAsked = String(Number(page.webglAsked ?? 0) + 1)
				if (missing) {
					return null
				}
			}
			return Reflect.apply(getContext, this, [kind, ...rest])
		} as typeof getContext
	}, isMissing)
}

/** Records each read from a WebGL context before the page knew that its first picture is drawn, and each encoded canvas that is not in memory. */
async function watchWaits(page: Page) {
	await page.addInitScript(() => {
		const waits = { reads: 0, early: 0, encoded: 0, onGpu: 0 }
		Object.assign(window, { waitsOfTheTest: () => waits })
		const ready = new WeakSet<WebGL2RenderingContext>()
		const { getSyncParameter, readPixels } = WebGL2RenderingContext.prototype
		WebGL2RenderingContext.prototype.getSyncParameter = function(this: WebGL2RenderingContext, sync, name) {
			const value: unknown = Reflect.apply(getSyncParameter, this, [sync, name])
			if (value === this.SIGNALED) {
				ready.add(this)
			}
			return value
		}
		WebGL2RenderingContext.prototype.readPixels = function(this: WebGL2RenderingContext, ...args: unknown[]) {
			waits.reads += 1
			waits.early += Number(!ready.has(this))
			Reflect.apply(readPixels, this, args)
		} as typeof readPixels
		const { toBlob } = HTMLCanvasElement.prototype
		HTMLCanvasElement.prototype.toBlob = function(this: HTMLCanvasElement, ...args) {
			waits.encoded += 1
			waits.onGpu += Number(this.getContext('2d')?.getContextAttributes().willReadFrequently !== true)
			Reflect.apply(toBlob, this, args)
		}
	})
}
const waitsOf = (page: Page) => page.evaluate('waitsOfTheTest()') as Promise<{ reads: number, early: number, encoded: number, onGpu: number }>
const webGlAsked = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset.webglAsked ?? 0))

const scrollsSideways = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth > document.scrollingElement!.clientWidth)
/** The elements that reach past the viewport's side, those inside the named scroller aside. */
function pastTheEdge(page: Page, scope: string) {
	return page.evaluate(([root, scroller]) => [...document.querySelectorAll(`${root} *`)]
		.filter((element) => element.closest(`${scroller}, .loupe-stage, .hidden-visually`) === null && getComputedStyle(element).visibility !== 'hidden' && element.getBoundingClientRect().width > 0)
		.filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5)
		.map((element) => element.getAttribute('class')), [scope, SCROLLS_SIDEWAYS] as const)
}
/** The place of the chip inside the filter bar; the toolbar above it may take another line for its count. */
function placeInBar(chip: Locator) {
	return chip.evaluate((element) => {
		const [box, bar] = [element.getBoundingClientRect(), element.closest('.filter-bar')!.getBoundingClientRect()]
		return { left: box.left - bar.left, top: box.top - bar.top, width: box.width, height: box.height }
	})
}
const boxesOf = (scope: Locator) => scope.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON() as DOMRect))
const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

// spec: EDIT-007.1, EDIT-007.3, EDIT-007.5
test('Done shows the edit on the tile and in the filmstrip', async ({ page }) => {
	await cull(page, [null, null])
	await plain(tile(page, 1))
	const original = await probe(tile(page, 1))
	const loupe = await openLoupe(page, 1)
	await plain(stripPhoto(page, 1))

	await edit(page, loupe, darken)
	await settledKey(stripPhoto(page, 1))
	expect(largestChange(original, await probe(stripPhoto(page, 1)))).toBeGreaterThan(VISIBLE_CHANGE)
	await expect(stripPhoto(page, 1)).toHaveAccessibleName('IMG_0001, edited')
	await expect(stripPhoto(page, 1).locator('.edited-mark')).toBeVisible()
	await expect(stripPhoto(page, 2).locator('.edited-mark')).toHaveCount(0)
	expect(await settledKey(tile(page, 1))).toBeTruthy()
	expect(largestChange(original, await probe(tile(page, 1)))).toBeGreaterThan(VISIBLE_CHANGE)
})

// spec: EDIT-007.3, EDIT-007.5, EDIT-007.6
test('Reset edit takes the edit away, and undo brings it back on the tile and in the filmstrip, also once it is stored', async ({ page }) => {
	await cull(page, [DARK, null])
	const loupe = await openLoupe(page, 1)
	const key = await settledKey(stripPhoto(page, 1))
	const edited = await probe(stripPhoto(page, 1))
	const original = await probe(stripPhoto(page, 2))
	expect(largestChange(original, edited)).toBeGreaterThan(VISIBLE_CHANGE)

	await edit(page, loupe, (screen) => screen.getByRole('button', { name: 'Reset edit' }).click())
	await plain(stripPhoto(page, 1))
	await expect(stripPhoto(page, 1).locator('.edited-mark')).toHaveCount(0)
	expect(await probe(stripPhoto(page, 1))).toEqual(original)
	await writesSettled(page)

	const cached = page.waitForResponse((response) => response.url().endsWith('/api/v1/xmp-cache') && response.request().method() === 'PUT' && response.ok())
	await page.keyboard.press('Control+z')
	expect(await settledKey(stripPhoto(page, 1))).toBe(key)
	expect(await probe(stripPhoto(page, 1))).toEqual(edited)
	await cached
	await writesSettled(page)
	expect(await settledKey(stripPhoto(page, 1))).toBe(key)
	expect(await probe(stripPhoto(page, 1))).toEqual(edited)
	await page.keyboard.press('Escape')
	await expect(loupe).toBeHidden()
	await settledKey(tile(page, 1))
	expect(largestChange(original, await probe(tile(page, 1)))).toBeGreaterThan(VISIBLE_CHANGE)
	await expect(mark(tile(page, 1))).toBeVisible()
	await expect(tile(page, 1)).toHaveAccessibleName(/, edited$/)
	await expect(mark(tile(page, 2))).toHaveCount(0)
})

// spec: EDIT-007.1, EDIT-005.7
test('a 1:1 crop makes the picture on the tile and in the filmstrip square', async ({ page }) => {
	await cull(page, [BRIGHT_SQUARE, BRIGHT])
	await settledKey(tile(page, 1))
	await settledKey(tile(page, 2))

	expect(await shapeOf(tile(page, 1))).toBeCloseTo(1, 1)
	expect(await shapeOf(tile(page, 2))).toBeCloseTo(1.5, 1)
	const [box] = await boxesOf(tile(page, 1).locator('.edited-thumb img'))
	expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(1)

	await openLoupe(page, 1)
	await settledKey(stripPhoto(page, 1))
	expect(await shapeOf(stripPhoto(page, 1))).toBeCloseTo(1, 1)
})

// spec: EDIT-007.7
test('a sidecar replaced on the server shows its edit after a reload', async ({ page }) => {
	const folder = await cull(page, [BRIGHT])
	const key = await settledKey(tile(page, 1))
	const bright = await probe(tile(page, 1))

	// Another length than the first one: the server's ETag comes from size and time, and the uploads share their time.
	await upload(page, `${folder}/IMG_0001.jpg.xmp`, sidecar('crs:Exposure2012="-2.00" crs:Contrast2012="-10"'))
	// Loads the page again.
	await cullFolder(page, folder)

	expect(await settledKey(tile(page, 1))).not.toBe(key)
	expect(largestChange(bright, await probe(tile(page, 1)))).toBeGreaterThan(VISIBLE_CHANGE)
})

// spec: EDIT-007.4, GRID-002.19
test('the filter Edited lists exactly the edited photos until the filters are cleared', async ({ page }) => {
	await cull(page, [BRIGHT, null, DARK, BRIGHT_SQUARE])
	await expect(page.getByRole('gridcell')).toHaveCount(4)
	await expect(mark(page.getByRole('grid', { name: 'Photos' }))).toHaveCount(3)

	await page.locator('.grid-toolbar').getByRole('button', { name: /^Filters/ }).click()
	await page.getByRole('group', { name: 'Edit', exact: true }).getByRole('button', { name: 'Edited' }).click()
	await expect(page.getByRole('gridcell')).toHaveCount(3)
	await expect(tile(page, 2)).toHaveCount(0)
	await expect(page.locator('.filter-bar__count')).toHaveText('3 of 4')

	await page.getByRole('button', { name: 'Clear filters' }).click()
	await expect(page.getByRole('gridcell')).toHaveCount(4)
})

// spec: EDIT-007.9
test('a grid of unedited photos asks for no WebGL context, however far it is scrolled', async ({ page }) => {
	await watchWebGl(page)
	await page.setViewportSize({ width: 360, height: 740 })
	await cull(page, Array.from({ length: 9 }, () => null))
	await plain(tile(page, 1))

	await tile(page, 9).scrollIntoViewIfNeeded()
	await expect(tile(page, 9)).toBeInViewport()
	await plain(tile(page, 9))

	expect(await webGlAsked(page)).toBe(0)
})

// spec: EDIT-007.9
test('every edited thumbnail is drawn on one WebGL context', async ({ page }) => {
	await watchWebGl(page)
	await cull(page, [BRIGHT, DARK, BRIGHT_SQUARE])
	for (const at of [1, 2, 3]) {
		await settledKey(tile(page, at))
	}

	expect(await webGlAsked(page)).toBe(1)
})

// spec: EDIT-007.16
test('the page never stands still for the first picture of the device, nor for a canvas on it', async ({ page }) => {
	await watchWaits(page)
	await cull(page, [BRIGHT, DARK])
	await settledKey(tile(page, 1))
	await settledKey(tile(page, 2))

	const { reads, early, encoded, onGpu } = await waitsOf(page)
	expect([early, onGpu]).toEqual([0, 0])
	expect(reads).toBeGreaterThan(0)
	expect(encoded).toBe(2)
})

// spec: EDIT-007.11
test('without WebGL2 a tile shows the unedited preview with the mark, and the loupe says once that edits cannot be shown', async ({ page }) => {
	await watchWebGl(page, true)
	await cull(page, [BRIGHT, DARK, null])
	await settledKey(tile(page, 1))
	await plain(tile(page, 3))
	expect(await probe(tile(page, 1))).toEqual(await probe(tile(page, 3)))
	await expect(mark(tile(page, 1))).toBeVisible()

	await openLoupe(page, 1)
	const message = page.getByText('Edits cannot be shown on this device.')
	await expect(message).toHaveCount(1)
	await expect(message).toBeVisible()
})

for (const viewport of SIZES) {
	test.describe(`at ${viewport.width} × ${viewport.height}`, () => {
		const isTouch = viewport.width < DESKTOP.width
		test.use({ viewport, hasTouch: isTouch })

		// spec: EDIT-007.4
		test('the filter Edited keeps its place in the bar when it is on, and nothing scrolls sideways', async ({ page }) => {
			await cull(page, [BRIGHT, null])
			await settledKey(tile(page, 1))
			await plain(tile(page, 2))
			expect(await scrollsSideways(page)).toBe(false)
			expect(await pastTheEdge(page, '.grid-screen')).toEqual([])

			const filters = page.locator('.grid-toolbar').getByRole('button', { name: /^Filters/ })
			await filters.click()
			const chip = page.getByRole('group', { name: 'Edit', exact: true }).getByRole('button', { name: 'Edited' })
			await chip.scrollIntoViewIfNeeded()
			const before = await placeInBar(chip)
			if (isTouch) {
				expect(await touchTargetFaults(chip)).toEqual([])
				expect(before.height).toBeGreaterThanOrEqual(MIN_TARGET_PX)
			}
			expect(await scrollsSideways(page)).toBe(false)
			await chip.click()
			await expect(chip).toHaveAttribute('aria-pressed', 'true')
			expect(await placeInBar(chip)).toEqual(before)
			await chip.click()
			await page.keyboard.press('Escape')
			if (await chip.isVisible()) {
				await filters.click()
			}
			await expect(chip).toBeHidden()
			await expect(page.getByRole('gridcell')).toHaveCount(2)
		})

		// spec: EDIT-007.1
		test('the marks cover no other mark, nothing moves when a photo gets its edit, and nothing scrolls sideways', async ({ page }) => {
			await cull(page, [BRIGHT, null])
			await settledKey(tile(page, 1))
			await plain(tile(page, 2))

			const tiles = await boxesOf(page.getByRole('gridcell'))
			const loupe = await openLoupe(page, 2)
			const strip = loupe.getByRole('navigation', { name: 'Filmstrip' }).getByRole('button')
			const thumbs = await boxesOf(strip)
			await edit(page, loupe, darken)
			await settledKey(stripPhoto(page, 2))
			await writesSettled(page)
			expect(await boxesOf(strip)).toEqual(thumbs)
			await loupe.getByRole('button', { name: 'Pick', exact: true }).first().click()
			await expect(stripPhoto(page, 2).locator('.loupe-filmstrip__flag')).toBeVisible()
			const [badge] = await boxesOf(stripPhoto(page, 2).locator('.edited-mark'))
			const [flag] = await boxesOf(stripPhoto(page, 2).locator('.loupe-filmstrip__flag'))
			expect([badge!.width, badge!.height, overlaps(badge!, flag!)]).toEqual([16, 16, false])
			expect(await scrollsSideways(page)).toBe(false)
			expect(await pastTheEdge(page, '.photo-loupe')).toEqual([])

			await page.keyboard.press('Escape')
			await expect(loupe).toBeHidden()
			expect(await boxesOf(page.getByRole('gridcell'))).toEqual(tiles)
			const [round] = await boxesOf(mark(tile(page, 2)))
			expect([round!.width, round!.height]).toEqual([22, 22])
			for (const other of await boxesOf(tile(page, 2).locator('.photo-tile__kind, .photo-tile__flag'))) {
				expect(overlaps(round!, other)).toBe(false)
			}
			// The mark takes no pointer event, so a tap on it opens the photo.
			await page.mouse.click(round!.x + round!.width / 2, round!.y + round!.height / 2)
			await expect(loupe).toBeVisible()
		})
	})
}
