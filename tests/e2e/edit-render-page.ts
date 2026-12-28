// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Page } from '@playwright/test'
import type { Rollup } from 'vite'
import type * as editSource from '../../src/edit/edit-source.ts'
import type * as exportTiles from '../../src/edit/export-tiles.ts'
import type * as renderer from '../../src/edit/renderer.ts'
import type { RgbaPixels } from '../../src/edit/renderer.ts'
import type * as webglSupport from '../../src/edit/webgl-support.ts'
import type * as adjustments from '../../src/logic/edit/adjustments/index.ts'
import type * as geometry from '../../src/logic/edit/geometry.ts'
import type * as reference from '../../src/logic/edit/reference.ts'
import type { Crop, EditSettings } from '../../src/logic/edit/schema.ts'
import type { Size } from '../../src/logic/loupe-zoom.ts'

import { fileURLToPath } from 'node:url'
import { build } from 'vite'

type EditModules = typeof editSource & typeof exportTiles & typeof renderer & typeof webglSupport & typeof adjustments & typeof geometry & typeof reference

declare global {
	interface Window {
		honeycombEdit: EditModules
		editTest: PageTools
	}
}

/** How a render is asked for: the canvas per pixel of the view, how much larger the photo is than its preview, and the preview's size where it is not the small one. */
interface Scale {
	readonly canvas: number
	readonly photo: number
	readonly preview?: Size
}

/** What the spec's page functions share. */
interface PageTools {
	picture(size?: Size): ImageData
	setUp(settings: EditSettings, scale?: Scale): { renderer: ReturnType<EditModules['createRenderer']>, canvas: HTMLCanvasElement, draw(): void, drawTiled(tile: Size): RgbaPixels, largestDifference(): number }
}

const ENTRY = 'edit-render-entry'
const NAME = 'honeycombEdit'
const MODULES = ['edit/edit-source.ts', 'edit/export-tiles.ts', 'edit/renderer.ts', 'edit/webgl-support.ts', 'logic/edit/geometry.ts', 'logic/edit/reference.ts', 'logic/edit/adjustments/index.ts']

/** The renderer and the reference as one script that sets a global. */
export async function bundleEditRender(): Promise<string> {
	const source = MODULES.map((module) => `export * from ${JSON.stringify(fileURLToPath(new URL(`../../src/${module}`, import.meta.url)))}`).join('\n')
	const result = await build({
		configFile: false,
		logLevel: 'error',
		plugins: [{
			name: ENTRY,
			// Vite turns the entry's name into a path.
			resolveId: (id) => id.endsWith(ENTRY) ? id : null,
			load: (id) => id.endsWith(ENTRY) ? source : null,
		}],
		build: { write: false, minify: false, lib: { entry: ENTRY, formats: ['iife'], name: NAME, fileName: NAME } },
	})
	const [bundle] = Array.isArray(result) ? result : [result as Rollup.RollupOutput]
	const [chunk] = bundle?.output ?? []
	if (chunk === undefined) {
		throw new Error('vite built no script')
	}
	return chunk.code
}

/** Defines in the page what its test functions share. */
function definePageTools(): void {
	const SMALL: Size = { width: 256, height: 171 }
	/** Colour ramps, waves, a hard edge and a hazy corner; no two edges or directions look alike. */
	const picture = ({ width, height } = SMALL) => {
		const image = new ImageData(width, height)
		for (let index = 0; index < width * height; index += 1) {
			const u = (index % width) / (width - 1)
			const v = Math.floor(index / width) / (height - 1)
			const wave = 0.12 * Math.sin(40 * u * u) * Math.cos(25 * v)
			const step = u > 0.62 && v < 0.55 ? 0.25 : 0
			const haze = 0.35 * Math.max(0, 1 - Math.hypot(u, v))
			const rgb = [u + wave - step, 0.85 * v + wave + haze, 0.5 * (1 - u) + 0.4 * v + haze]
			rgb.forEach((value, channel) => {
				image.data[index * 4 + channel] = 255 * value
			})
			image.data[index * 4 + 3] = 255
		}
		return image
	}
	window.editTest = {
		picture,
		setUp: (settings, scale = { canvas: 1, photo: 1 }) => {
			const { createRenderer, fullCrop, renderReference, sourceOfImage, tilesOf, viewTransform } = window.honeycombEdit
			const image = picture(scale.preview)
			const { width, height } = image
			const photo = { width: width * scale.photo, height: height * scale.photo }
			const crop = settings.crop ?? fullCrop(image)
			const enlarged: Crop = { cx: crop.cx * scale.photo, cy: crop.cy * scale.photo, w: crop.w * scale.photo, h: crop.h * scale.photo, angle: crop.angle }
			const output = { width: Math.round(crop.w * scale.canvas), height: Math.round(crop.h * scale.canvas) }
			const asked = { ...settings, crop: settings.crop && enlarged }
			const view = { ...viewTransform(enlarged, photo, false), canvas: output }
			const canvas = document.createElement('canvas')
			const renderer = createRenderer(canvas)
			renderer.setSource(sourceOfImage(image, photo))
			return {
				renderer,
				canvas,
				draw: () => renderer.draw(asked, view),
				drawTiled: (tile) => {
					const { width, height } = output
					const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
					for (const area of tilesOf(output, tile)) {
						renderer.draw(asked, view, { area })
						context.drawImage(canvas, area.left, area.top)
					}
					return context.getImageData(0, 0, width, height)
				},
				largestDifference: () => {
					const drawn = renderer.readPixels()
					const data = Float32Array.from(image.data.filter((_, index) => index % 4 !== 3), (level) => level / 255)
					const expected = renderReference({ source: { kind: 'rendered' }, width, height, data }, settings, output)
					if (drawn.width !== expected.width || drawn.height !== expected.height || drawn.data.length !== expected.data.length || drawn.data.length === 0) {
						throw new Error(`drew ${drawn.width}x${drawn.height}, expected ${expected.width}x${expected.height}`)
					}
					return expected.data.reduce((largest, value, index) => Math.max(largest, Math.abs(value - (drawn.data[index] ?? Number.NaN)) * 255), 0)
				},
			}
		},
	}
}

/** Loads the script and the page tools into an empty page. */
export async function openEditRender(page: Page, script: string): Promise<void> {
	await page.goto('about:blank')
	await page.addScriptTag({ content: script })
	await page.evaluate(definePageTools)
}
