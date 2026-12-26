// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EditSettings } from '../../src/logic/edit/schema.ts'

import { expect, test } from '@playwright/test'
import { bundleEditRender, openEditRender } from './edit-render-page.ts'
import { SOFTWARE_WEBGL } from './software-webgl.ts'

test.use({ launchOptions: SOFTWARE_WEBGL })

/** The largest difference of one channel of one pixel, of 255. */
const LIMIT = 2
const edit = (values: Record<string, number>): EditSettings => ({ values, grayscale: false, crop: null })
const EFFECTS = edit({ texture: 50, clarity: 40, dehaze: 30, sharpening: 80 })
const CROPPED: EditSettings = { values: { vignette: -50 }, grayscale: true, crop: { cx: 17, cy: -11, w: 128, h: 86, angle: 7.5 } }
const EDITS: readonly (readonly [string, EditSettings])[] = [
	['Exposure and Contrast', edit({ exposure: 1, contrast: 30 })],
	['Highlights and Shadows', edit({ highlights: -80, shadows: 60 })],
	['Whites and Blacks', edit({ whites: 40, blacks: -40 })],
	['Temp, Tint, Vibrance and Saturation', edit({ incrementalTemperature: 30, incrementalTint: -20, vibrance: 40, saturation: -20 })],
	['Texture, Clarity, Dehaze and Sharpening', EFFECTS],
	['Vignette, Black and white and a turned crop', CROPPED],
]

let script = ''

test.beforeAll(async () => {
	script = await bundleEditRender()
})

test.beforeEach(async ({ page }) => {
	await openEditRender(page, script)
})

for (const [name, settings] of EDITS) {
	// spec: EDIT-002.7
	test(`the shader draws ${name} as the reference does`, async ({ page }) => {
		const largest = await page.evaluate((asked) => {
			const { draw, largestDifference } = window.editTest.setUp(asked)
			draw()
			return largestDifference()
		}, settings)

		expect(largest, `largest difference ${largest.toFixed(2)} of 255`).toBeLessThanOrEqual(LIMIT)
	})
}

for (const [name, settings] of EDITS) {
	// spec: EDIT-008.10
	test(`tiles of ${name} join without a seam`, async ({ page }) => {
		const result = await page.evaluate((asked) => {
			// Two pixels of canvas per pixel of the picture, as a tile's border may then lie inside one.
			const { renderer, draw, drawTiled } = window.editTest.setUp(asked, { canvas: 2, photo: 1 })
			draw()
			const whole = renderer.readRgba()
			const tiled = drawTiled({ width: 101, height: 67 })
			const differences = Array.from(whole.data, (level, index) => Math.abs(level - (tiled.data[index] ?? Number.NaN)))
			return { sizes: [[whole.width, whole.height], [tiled.width, tiled.height]], isDrawn: new Set(whole.data).size > 10, largest: differences.reduce((most, each) => Math.max(most, each), 0) }
		}, settings)

		expect(result.sizes[1]).toEqual(result.sizes[0])
		expect(result.isDrawn).toBe(true)
		expect(result.largest, 'largest difference of 255').toBe(0)
	})
}

// spec: EDIT-002.1
test('neutral settings draw the picture as it is, from pixels and from a bitmap', async ({ page }) => {
	const changed = await page.evaluate(async () => {
		const { createRenderer, fullCrop, sourceOfImage, viewTransform } = window.honeycombEdit
		const image = window.editTest.picture()
		const renderer = createRenderer(document.createElement('canvas'))
		const counts: number[] = []
		for (const pixels of [image, await createImageBitmap(image)]) {
			renderer.setSource(sourceOfImage(pixels, image))
			renderer.draw({ values: {}, grayscale: false, crop: null }, { ...viewTransform(fullCrop(image), image, false), canvas: image })
			const { data } = renderer.readPixels()
			const levels = image.data.filter((_, index) => index % 4 !== 3)
			counts.push(data.length === levels.length ? levels.filter((level, index) => Math.round((data[index] ?? Number.NaN) * 255) !== level).length : Number.NaN)
		}
		return counts
	})

	expect(changed).toEqual([0, 0])
})

// spec: EDIT-002.11
test('one and two device pixels per CSS pixel draw the same picture, and the last frame has a time', async ({ page }) => {
	const result = await page.evaluate((asked) => {
		return [0.5, 1, 2].map((canvas) => {
			const { renderer, draw, largestDifference } = window.editTest.setUp(asked, { canvas, photo: 1 })
			const before = renderer.frameMs()
			draw()
			return { before, after: typeof renderer.frameMs(), largest: largestDifference() }
		})
	}, CROPPED)

	expect(result.map(({ before, after }) => [before, after])).toEqual([[null, 'number'], [null, 'number'], [null, 'number']])
	for (const { largest } of result) {
		expect(largest, `largest difference ${largest.toFixed(2)} of 255`).toBeLessThanOrEqual(LIMIT)
	}
})

// spec: EDIT-002.7
test('a preview smaller than its photo is drawn like the photo', async ({ page }) => {
	const largest = await page.evaluate((all) => all.map((asked) => {
		const { draw, largestDifference } = window.editTest.setUp(asked, { canvas: 1, photo: 3 })
		draw()
		return largestDifference()
	}), [EFFECTS, CROPPED])

	expect(largest).toHaveLength(2)
	expect(Math.max(...largest), `largest differences ${largest.join(', ')} of 255`).toBeLessThanOrEqual(LIMIT)
})

for (const preview of [{ width: 1500, height: 1000 }, { width: 1000, height: 1500 }]) {
	// Above 1024 px Sharpening's neighbours lie between pixels, and above 480 px the maps come from a reduced copy.
	// spec: EDIT-002.7
	test(`a preview of ${preview.width} by ${preview.height} is drawn as the reference does`, async ({ page }) => {
		const largest = await page.evaluate(({ asked, size }) => {
			const { draw, largestDifference } = window.editTest.setUp(asked, { canvas: 1, photo: 1, preview: size })
			draw()
			return largestDifference()
		}, { asked: EFFECTS, size: preview })

		expect(largest, `largest difference ${largest.toFixed(2)} of 255`).toBeLessThanOrEqual(LIMIT)
	})
}

test('outside the photo the crop tool shows nothing', async ({ page }) => {
	const alpha = await page.evaluate(() => {
		const { createRenderer, sourceOfImage, viewTransform } = window.honeycombEdit
		const image = window.editTest.picture()
		const canvas = document.createElement('canvas')
		const renderer = createRenderer(canvas)
		const crop = { cx: 0, cy: 0, w: 100, h: 60, angle: 20 }
		renderer.setSource(sourceOfImage(image, image))
		renderer.draw({ values: {}, grayscale: false, crop }, { ...viewTransform(crop, image, true), canvas: { width: 101, height: 101 } })
		const at = (x: number, y: number) => {
			const pixel = new Uint8Array(4)
			const gl = canvas.getContext('webgl2')
			gl?.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
			return pixel[3]
		}
		return [at(50, 50), at(0, 0), at(100, 0), at(0, 100), at(100, 100)]
	})

	expect(alpha).toEqual([255, 0, 0, 0, 0])
})

// spec: EDIT-002.12
test('a context that is lost and restored draws the same pixels again', async ({ page }) => {
	const lost = await page.evaluateHandle(async (asked) => {
		const test = window.editTest.setUp(asked)
		test.draw()
		const before = test.renderer.readPixels().data
		const gl = test.canvas.getContext('webgl2')
		const loss = gl?.getExtension('WEBGL_lose_context')
		if (!gl || !loss) {
			throw new Error('WEBGL_lose_context is missing')
		}
		const event = new Promise<void>((resolve) => test.canvas.addEventListener('webglcontextlost', () => resolve(), { once: true }))
		loss.loseContext()
		await event
		return { ...test, before, gl, loss }
	}, EFFECTS)
	const failure = await lost.evaluate(({ draw }) => {
		try {
			draw()
			return 'drawn'
		} catch (error) {
			return error instanceof window.honeycombEdit.EditingUnavailableError ? 'typed' : String(error)
		}
	})
	expect(failure).toBe('typed')

	// A step of its own: the browser allows the restore only once the lost event is over.
	const result = await lost.evaluate(async ({ renderer, canvas, before, gl, loss }) => {
		const { width, height } = canvas
		// Read inside the event, before anything else could draw.
		const restored = new Promise<Uint8Array>((resolve) => canvas.addEventListener('webglcontextrestored', () => {
			const pixels = new Uint8Array(width * height * 4)
			gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
			resolve(pixels)
		}, { once: true }))
		loss.restoreContext()
		const drawn = await restored
		const after = renderer.readPixels().data
		const levelAt = (index: number) => {
			const pixel = Math.floor(index / 3)
			const row = height - 1 - Math.floor(pixel / width)
			return drawn[(row * width + pixel % width) * 4 + index % 3]
		}
		return {
			changedInEvent: before.filter((value, index) => Math.round(value * 255) !== levelAt(index)).length,
			changedLater: before.filter((value, index) => value !== after[index]).length,
			levels: new Set(before).size,
		}
	})

	expect(result).toEqual({ changedInEvent: 0, changedLater: 0, levels: expect.any(Number) })
	expect(result.levels).toBeGreaterThan(100)
})

test('a stage that does not compile is named', async ({ page }) => {
	const message = await page.evaluate(() => {
		const { adjustments, createRenderer, sourceOfImage } = window.honeycombEdit
		const image = window.editTest.picture()
		const registered = adjustments.map((stage) => stage.id === 'contrast' ? { ...stage, glsl: 'return nothing;' } : stage)
		try {
			createRenderer(document.createElement('canvas'), { registered }).setSource(sourceOfImage(image, image))
			return 'compiled'
		} catch (error) {
			return String(error)
		}
	})

	expect(message).toContain('The stage contrast does not compile')
})

test('WebGL2 is there, so editing is available', async ({ page }) => {
	expect(await page.evaluate(() => window.honeycombEdit.canEdit())).toBe(true)
})
