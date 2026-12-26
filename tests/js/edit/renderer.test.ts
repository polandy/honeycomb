// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { View } from '../../../src/edit/renderer.ts'
import type { PixelGrid } from '../../../src/logic/edit/aux.ts'
import type { Crop, EditSettings } from '../../../src/logic/edit/schema.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'
import type { Faults } from './fake-webgl.ts'

import { describe, expect, it } from 'vitest'
import { sourceOfImage } from '../../../src/edit/edit-source.ts'
import { createRenderer } from '../../../src/edit/renderer.ts'
import { EditingUnavailableError, TextureTooLargeError } from '../../../src/edit/webgl-support.ts'
import { adjustments } from '../../../src/logic/edit/adjustments/index.ts'
import { buildAux } from '../../../src/logic/edit/aux.ts'
import { fullCrop, viewTransform } from '../../../src/logic/edit/geometry.ts'
import { HeadNotAvailableError } from '../../../src/logic/edit/reference.ts'
import { neutral, paramsOf } from '../../../src/logic/edit/schema.ts'
import { fakeWebGl } from './fake-webgl.ts'

const PHOTO: Size = { width: 4, height: 2 }
const RGBA8 = 8
const RGBA16F = 9
const NEUTRAL = neutral({ kind: 'rendered' })
const EXPOSED: EditSettings = { values: { exposure: 1 }, grayscale: false, crop: null }

/** A picture whose red is the pixel's index times ten. */
function picture({ width, height }: Size): ImageData {
	const data = Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) => index % 4 === 0 ? index / 4 * 10 : 255)
	return { width, height, data, colorSpace: 'srgb' } as ImageData
}

/** The same picture as the reference renderer and the maps read it. */
function gridOf({ width, height, data }: ImageData): PixelGrid {
	return { source: { kind: 'rendered' }, width, height, data: Float32Array.from(data.filter((_, index) => index % 4 !== 3), (level) => level / 255) }
}

const sourceOf = (size: Size = PHOTO): EditSource => sourceOfImage(picture(size), size)
const viewOf = (canvas: Size = PHOTO, crop: Crop = fullCrop(PHOTO), cropTool = false): View => ({ ...viewTransform(crop, PHOTO, cropTool), canvas })

/** A renderer on a fake context, with a clock that gives the listed times. */
function rendererWith({ times = [], ...faults }: Faults & { times?: number[] } = {}) {
	const fake = fakeWebGl(faults)
	const left = [...times]
	const renderer = createRenderer(fake.canvas, { clock: () => left.shift() ?? 0 })
	return { fake, renderer }
}

describe('setSource', () => {
	it('uploads the picture and its maps once and frees those of the picture before', () => {
		const { fake, renderer } = rendererWith()
		const [first, second] = [sourceOf(), sourceOf()]
		renderer.setSource(first)
		const old = [...fake.textures]
		renderer.setSource(second)

		expect(fake.uploads.map(({ format }) => format)).toEqual([RGBA8, RGBA16F, RGBA8, RGBA16F])
		expect(fake.uploads[0]?.pixels).toBe(first.pixels)
		expect(fake.uploads[2]?.pixels).toBe(second.pixels)
		expect(old).toHaveLength(2)
		expect(fake.textures.size).toBe(2)
		expect(old.some((texture) => fake.textures.has(texture))).toBe(false)
		expect(fake.programs.size).toBe(1)
	})

	it('hands the shader the maps of the reference, four values a pixel', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(NEUTRAL, viewOf())
		const maps = buildAux(gridOf(picture(PHOTO)))
		const expected = Array.from({ length: 8 }, (_, index) => {
			const { blurSmall, blurLarge, darkChannel } = maps.at(index % 4, Math.floor(index / 4))
			return [Number(blurSmall), Number(blurLarge), Number(darkChannel), 0]
		})
		const { pixels, width, height } = fake.uploads[1] ?? {}

		expect([width, height]).toEqual([4, 2])
		expect(pixels).toEqual(Float32Array.from(expected.flat()))
		expect(fake.draws[0]?.get('u_airlight')).toEqual(maps.at(0, 0).airlight)
	})

	it('keeps the picture it has when the next one is a RAW, which has no head yet', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		const before = [...fake.textures]

		expect(() => renderer.setSource({ ...sourceOf(), kind: 'raw' })).toThrow(HeadNotAvailableError)
		expect([...fake.textures]).toEqual(before)
		renderer.draw(EXPOSED, viewOf())
		expect(fake.draws).toHaveLength(1)
	})

	it.each(adjustments.map(({ id, glsl }) => [id, glsl] as const))('names the stage %s when its shader does not compile', (id, glsl) => {
		const { fake, renderer } = rendererWith({ broken: glsl.trim() })

		expect(() => renderer.setSource(sourceOf())).toThrow(`The stage ${id} does not compile`)
		expect([fake.shaders.size, fake.programs.size, fake.textures.size]).toEqual([0, 0, 0])
	})

	it('names the shader itself when the fault is in no stage', () => {
		const { renderer } = rendererWith({ broken: 'void main()' })

		expect(() => renderer.setSource(sourceOf())).toThrow('The shader does not compile')
	})

	it('says so when the shader does not link', () => {
		const { fake, renderer } = rendererWith({ failsToLink: true })

		expect(() => renderer.setSource(sourceOf())).toThrow('The shader does not link: too many varyings')
		expect([fake.shaders.size, fake.programs.size]).toEqual([0, 0])
	})
})

describe('draw', () => {
	it('sets every uniform, a missing value as its neutral one', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw({ ...EXPOSED, grayscale: true }, viewOf())
		const drawn = fake.draws[0]

		expect(fake.declared()).toContain('u_vignetteMidpoint')
		expect([...drawn?.keys() ?? []].toSorted()).toEqual(fake.declared().toSorted())
		const values = Object.fromEntries(paramsOf('rendered').map(({ id }) => [id, drawn?.get(`u_${id}`)?.[0]]))
		expect(values).toEqual({ ...NEUTRAL.values, exposure: 1 })
		expect(drawn?.get('u_grayscale')).toEqual([1])
	})

	it('places the crop by the view and the angle', () => {
		const { fake, renderer } = rendererWith()
		const crop: Crop = { cx: 1, cy: 0, w: 2, h: 1, angle: 90 }
		renderer.setSource(sourceOf())
		renderer.draw({ ...EXPOSED, crop }, viewOf(PHOTO, crop, true))
		const drawn = fake.draws[0]
		const numbers = (name: string) => drawn?.get(name)?.map((value) => Number(value.toFixed(9)) + 0)

		expect(numbers('u_viewCentre')).toEqual([0, 0])
		expect(numbers('u_viewSize')).toEqual([2, 4])
		expect(numbers('u_cropCentre')).toEqual([0, -1])
		expect(numbers('u_cropSize')).toEqual([2, 1])
		expect(numbers('u_turn')).toEqual([0, 1])
		expect(numbers('u_photo')).toEqual([4, 2])
	})

	it('takes an empty crop as the whole picture', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw({ ...EXPOSED, crop: { cx: 1, cy: 1, w: 0, h: 0, angle: 5 } }, viewOf())

		expect(fake.draws[0]?.get('u_cropSize')).toEqual([4, 2])
		expect(fake.draws[0]?.get('u_turn')).toEqual([1, 0])
	})

	it('takes the canvas size from the view', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf({ width: 40, height: 20 }))
		renderer.draw(EXPOSED, viewOf({ width: 80, height: 40 }))

		expect(fake.viewports).toEqual([[0, 0, 40, 20], [0, 0, 80, 40]])
		expect([fake.canvas.width, fake.canvas.height]).toEqual([80, 40])
	})

	// spec: EDIT-002.11
	it('reports the time of the last frame, and none before the first', () => {
		const { renderer } = rendererWith({ times: [100, 107, 200, 203] })
		renderer.setSource(sourceOf())

		expect(renderer.frameMs()).toBeNull()
		renderer.draw(EXPOSED, viewOf())
		expect(renderer.frameMs()).toBe(7)
		renderer.draw(EXPOSED, viewOf())
		expect(renderer.frameMs()).toBe(3)
	})

	it('needs a source', () => {
		const { fake, renderer } = rendererWith()

		expect(() => renderer.draw(EXPOSED, viewOf())).toThrow('The renderer has no source.')
		expect(fake.draws).toEqual([])
	})
})

describe('readPixels', () => {
	it('gives the last picture from the top row down, three values a pixel', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf({ width: 2, height: 3 }))
		const { source, width, height, data } = renderer.readPixels()

		expect({ source, width, height }).toEqual({ source: { kind: 'rendered' }, width: 2, height: 3 })
		expect(data).toEqual(Float32Array.from([2, 1, 0].flatMap((row) => Array.from({ length: 6 }, () => row / 255))))
		// The browser may have cleared the canvas since, so it is drawn again.
		expect(fake.draws).toHaveLength(2)
	})

	it('needs a drawn picture', () => {
		const { renderer } = rendererWith()
		renderer.setSource(sourceOf())

		expect(() => renderer.readPixels()).toThrow('The renderer has drawn nothing yet.')
	})
})

describe('sample', () => {
	const WIDE: Size = { width: 1000, height: 500 }

	// spec: EDIT-009.4
	it('draws the last picture small, off the canvas and without the split, and frees what it took', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf(WIDE), { split: { left: 0, top: 0, width: 500, height: 500 } })
		const pixels = renderer.sample(256)

		expect(fake.offscreen).toEqual([false, false, true])
		expect(fake.viewports.at(-1)).toEqual([0, 0, 256, 128])
		expect(fake.scissors.at(-1)).toBeNull()
		expect(fake.draws.at(-1)).toEqual(fake.draws[0])
		expect(pixels).toBeInstanceOf(Uint8ClampedArray)
		expect(pixels).toHaveLength(256 * 128 * 4)
		expect([pixels[0], pixels.at(-1)]).toEqual([0, 127])
		expect([fake.canvas.width, fake.canvas.height]).toEqual([1000, 500])
		expect([fake.framebuffers.size, fake.textures.size]).toEqual([0, 2])
	})

	it('never samples more pixels than the picture has, and at least one', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(NEUTRAL, viewOf({ width: 40, height: 20 }))
		renderer.sample(256)
		expect(fake.viewports.at(-1)).toEqual([0, 0, 40, 20])

		renderer.draw(NEUTRAL, viewOf({ width: 3000, height: 1 }))
		expect(renderer.sample(256)).toHaveLength(256 * 4)
	})

	it('draws the next picture on the canvas again', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf(WIDE))
		renderer.sample(256)
		renderer.draw(EXPOSED, viewOf(WIDE))

		expect(fake.offscreen).toEqual([false, true, false])
		expect(fake.viewports.at(-1)).toEqual([0, 0, 1000, 500])
	})

	it('needs a drawn picture and the context', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		expect(() => renderer.sample(256)).toThrow('The renderer has drawn nothing yet.')

		renderer.draw(EXPOSED, viewOf())
		fake.loseSilently()
		expect(() => renderer.sample(256)).toThrow(EditingUnavailableError)
	})
})

describe('a lost context', () => {
	it('asks for the context back, and uploads and draws the last picture again when it comes', () => {
		const { fake, renderer } = rendererWith()
		const source = sourceOf()
		renderer.setSource(source)
		renderer.draw(EXPOSED, viewOf())

		expect(fake.lose().defaultPrevented).toBe(true)
		expect(fake.draws).toHaveLength(1)
		fake.restore()

		expect(fake.uploads).toHaveLength(4)
		expect(fake.uploads[2]?.pixels).toBe(source.pixels)
		expect(fake.draws).toHaveLength(2)
		expect(fake.draws[1]).toEqual(fake.draws[0])
		expect([fake.textures.size, fake.programs.size]).toEqual([2, 1])
	})

	// spec: EDIT-002.12
	it('makes the next draw and read throw the typed error while it is away, and draws what was asked for last', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf())
		fake.lose()

		expect(() => renderer.draw({ ...EXPOSED, values: { exposure: 2 } }, viewOf())).toThrow(EditingUnavailableError)
		expect(() => renderer.readPixels()).toThrow(EditingUnavailableError)
		expect(fake.draws).toHaveLength(1)
		fake.restore()
		expect(fake.draws.map((draw) => draw.get('u_exposure'))).toEqual([[1], [2]])
	})

	it('is noticed before the browser says so', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		fake.loseSilently()

		expect(() => renderer.draw(EXPOSED, viewOf())).toThrow(EditingUnavailableError)
	})

	it('keeps a source set while it is away, and draws it only when asked', () => {
		const { fake, renderer } = rendererWith()
		const next = sourceOf()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf())
		fake.lose()
		renderer.setSource(next)
		expect(fake.uploads).toHaveLength(2)
		fake.restore()

		expect(fake.uploads[2]?.pixels).toBe(next.pixels)
		expect(fake.draws).toHaveLength(1)
		renderer.draw(EXPOSED, viewOf())
		expect(fake.draws).toHaveLength(2)
	})

	it.each([1, 2])('that goes away %i times while the shader compiles is no fault of the shader', (lossesInCompile) => {
		const { fake, renderer } = rendererWith({ lossesInCompile })
		renderer.setSource(sourceOf())

		expect(() => renderer.draw(EXPOSED, viewOf())).toThrow(EditingUnavailableError)
		for (let loss = 0; loss < lossesInCompile; loss += 1) {
			expect(fake.draws).toEqual([])
			fake.lose()
			fake.restore()
		}
		expect(fake.uploads).toHaveLength(2)
		expect(fake.draws).toHaveLength(1)
	})

	it('refuses a RAW as it does otherwise', () => {
		const { fake, renderer } = rendererWith()
		fake.lose()

		expect(() => renderer.setSource({ ...sourceOf(), kind: 'raw' })).toThrow(HeadNotAvailableError)
	})

	it('comes back without a source to nothing', () => {
		const { fake } = rendererWith()
		fake.lose()
		fake.restore()

		expect([fake.uploads, fake.draws, fake.programs.size]).toEqual([[], [], 0])
	})
})

describe('a device with a small drawing buffer', () => {
	// spec: EDIT-008.4
	it('fails loud instead of drawing the picture smaller than the canvas', () => {
		const { fake, renderer } = rendererWith({ maxDrawing: 3 })
		renderer.setSource(sourceOf())

		expect(() => renderer.draw(NEUTRAL, viewOf())).toThrow(TextureTooLargeError)
		expect(() => renderer.draw(NEUTRAL, viewOf())).toThrow('4 px long and this device takes 3 px')
		expect(fake.draws).toEqual([])
		renderer.draw(NEUTRAL, viewOf({ width: 3, height: 2 }))
		expect(fake.draws).toHaveLength(1)
	})
})

describe('an area of the picture', () => {
	const AREA = { left: 1, top: 0, width: 2, height: 1 }

	// spec: EDIT-008.10
	it('is drawn on a canvas of its own size, through the viewport of the whole picture', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf())
		renderer.draw(EXPOSED, viewOf(), { area: AREA })

		expect([fake.canvas.width, fake.canvas.height]).toEqual([2, 1])
		expect(fake.viewports).toEqual([[0, 0, 4, 2], [-1, -1, 4, 2]])
		expect(fake.draws[1]).toEqual(fake.draws[0])
		expect(renderer.readRgba()).toMatchObject({ width: 2, height: 1 })
		expect(renderer.readPixels()).toMatchObject({ width: 2, height: 1 })
	})

	it('keeps the unedited part of the split where it is on the whole picture', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf(), { area: AREA, split: { left: 2, top: 0, width: 2, height: 2 } })

		expect(fake.scissors).toEqual([null, [1, -1, 2, 2]])
	})

	// spec: EDIT-008.4
	it.each([
		['whole where it fits', {}, { width: 7728, height: 5152 }],
		['halved along its longer edge under an area cap', { maxDrawingArea: 5760 ** 2 }, { width: 3864, height: 5152 }],
		['halved until both edges fit', { maxDrawing: 3000 }, { width: 1932, height: 2576 }],
	])('is %s', (_what, faults, tile) => {
		const { renderer } = rendererWith(faults)

		expect(renderer.tileOf({ width: 7728, height: 5152 })).toEqual(tile)
	})

	it('fails loud where the device draws no pixel at all', () => {
		expect(() => rendererWith({ maxDrawing: 0 }).renderer.tileOf(PHOTO)).toThrow(TextureTooLargeError)
	})
})

describe('dispose', () => {
	it('leaves nothing alive after 50 renderers', () => {
		for (let round = 0; round < 50; round += 1) {
			const { fake, renderer } = rendererWith()
			renderer.setSource(sourceOf())
			renderer.draw(EXPOSED, viewOf())
			expect([fake.textures.size, fake.programs.size]).toEqual([2, 1])
			renderer.dispose()
			expect([fake.textures.size, fake.programs.size, fake.shaders.size]).toEqual([0, 0, 0])
		}
	})

	it('makes every later call throw, and a second dispose changes nothing', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf())
		renderer.dispose()
		renderer.dispose()

		for (const call of [() => renderer.setSource(sourceOf()), () => renderer.draw(EXPOSED, viewOf()), () => renderer.readPixels(), () => renderer.frameMs()]) {
			expect(call).toThrow('The renderer is disposed.')
		}
		expect(fake.draws).toHaveLength(1)
	})

	it('leaves the canvas alone when its context is lost and restored later', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf())
		renderer.dispose()

		expect(fake.lose().defaultPrevented).toBe(false)
		fake.restore()
		expect([fake.uploads.length, fake.draws.length]).toEqual([2, 1])
	})
})

describe('sourceOfImage', () => {
	it('is a rendered picture with the maps of the reference', () => {
		const image = picture(PHOTO)
		const source = sourceOfImage(image, PHOTO)
		const maps = buildAux(gridOf(image))

		expect(source).toMatchObject({ kind: 'rendered', width: 4, height: 2 })
		expect(source.pixels).toBe(image)
		for (const [x, y] of [[0, 0], [3, 1], [2, 0]] as const) {
			expect(source.aux.at(x, y)).toEqual(maps.at(x, y))
		}
	})

	it('reads the maps of a smaller preview by the place in the whole picture', () => {
		const image = picture(PHOTO)
		const source = sourceOfImage(image, { width: 12, height: 6 })
		const maps = buildAux(gridOf(image))

		expect(source).toMatchObject({ width: 12, height: 6 })
		// The middle of each block of 3 by 3 is the middle of one pixel of the preview.
		expect(source.aux.at(10, 4).blurSmall).toBeCloseTo(Number(maps.at(3, 1).blurSmall), 9)
		expect(source.aux.at(1, 1).blurLarge).toBeCloseTo(Number(maps.at(0, 0).blurLarge), 9)
	})

	it.each([
		['a bitmap', (size: Size) => size as ImageBitmap, 1],
		['an image element', ({ width, height }: Size) => ({ width: 1, height: 1, naturalWidth: width, naturalHeight: height }) as HTMLImageElement, 1],
		['pixels', (size: Size) => picture(size), 2],
	])('reduces %s larger than 480 px before it makes the maps', (_name, imageOf, canvases) => {
		const created: HTMLCanvasElement[] = []
		const drawn: unknown[][] = []
		const image = imageOf({ width: 960, height: 20 })
		const createCanvas = () => {
			const canvas = document.createElement('canvas')
			const context = {
				putImageData: (pixels: unknown) => expect(pixels).toBe(image),
				drawImage: (_image: unknown, ...area: unknown[]) => drawn.push(area),
				getImageData: (_x: number, _y: number, width: number, height: number) => picture({ width, height }),
			}
			created.push(Object.assign(canvas, { getContext: () => context }))
			return canvas
		}
		const source = sourceOfImage(image, { width: 960, height: 20 }, createCanvas)
		const maps = buildAux(gridOf(picture({ width: 480, height: 10 })))

		expect(drawn).toEqual([[0, 0, 480, 10]])
		expect(created).toHaveLength(canvases)
		expect(source.pixels).toBe(image)
		expect(source.aux.at(0.5, 0.5).blurSmall).toBeCloseTo(Number(maps.at(0, 0).blurSmall), 9)
	})

	it('halves a large picture step by step', () => {
		const drawn: unknown[][] = []
		const newCanvas = () => Object.assign(document.createElement('canvas'), {
			getContext: () => ({
				drawImage: (_image: unknown, ...area: unknown[]) => drawn.push(area),
				getImageData: (_x: number, _y: number, width: number, height: number) => picture({ width, height }),
			}),
		})
		sourceOfImage({ width: 1500, height: 30 } as ImageBitmap, { width: 6000, height: 120 }, newCanvas)

		expect(drawn).toEqual([[0, 0, 750, 15], [0, 0, 480, 10]])
	})

	it('gives the typed error when the browser has no canvas to read with', () => {
		const createCanvas = () => Object.assign(document.createElement('canvas'), { getContext: () => null })

		expect(() => sourceOfImage({ width: 2, height: 2 } as ImageBitmap, PHOTO, createCanvas)).toThrow(EditingUnavailableError)
	})
})

describe('a device with small textures', () => {
	it('takes a preview as large as its limit and refuses a larger one by a typed error, keeping the picture before', () => {
		const { fake, renderer } = rendererWith({ maxTexture: 6 })
		renderer.setSource(sourceOf({ width: 6, height: 2 }))
		const textures = [...fake.textures]

		expect(() => renderer.setSource(sourceOf({ width: 7, height: 2 }))).toThrow(EditingUnavailableError)
		expect(() => renderer.setSource(sourceOf({ width: 2, height: 7 }))).toThrow('7 px')

		expect([...fake.textures]).toEqual(textures)
		renderer.draw(NEUTRAL, viewOf())
		expect(fake.draws).toHaveLength(1)
	})
})

describe('an area of the picture', () => {
	const AREA = { left: 1, top: 0, width: 2, height: 1 }

	// spec: EDIT-008.10
	it('is drawn on a canvas of its own size, through the viewport of the whole picture', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf())
		renderer.draw(EXPOSED, viewOf(), { area: AREA })

		expect([fake.canvas.width, fake.canvas.height]).toEqual([2, 1])
		expect(fake.viewports).toEqual([[0, 0, 4, 2], [-1, -1, 4, 2]])
		expect(fake.draws[1]).toEqual(fake.draws[0])
		expect(renderer.readRgba()).toMatchObject({ width: 2, height: 1 })
		expect(renderer.readPixels()).toMatchObject({ width: 2, height: 1 })
	})

	it('keeps the unedited part of the split where it is on the whole picture', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf(), { area: AREA, split: { left: 2, top: 0, width: 2, height: 2 } })

		expect(fake.scissors).toEqual([null, [1, -1, 2, 2]])
	})

	// spec: EDIT-008.4
	it.each([
		['whole where it fits', {}, { width: 7728, height: 5152 }],
		['halved along its longer edge under an area cap', { maxDrawingArea: 5760 ** 2 }, { width: 3864, height: 5152 }],
		['halved until both edges fit', { maxDrawing: 3000 }, { width: 1932, height: 2576 }],
	])('is %s', (_what, faults, tile) => {
		const { renderer } = rendererWith(faults)

		expect(renderer.tileOf({ width: 7728, height: 5152 })).toEqual(tile)
	})

	it('fails loud where the device draws no pixel at all', () => {
		expect(() => rendererWith({ maxDrawing: 0 }).renderer.tileOf(PHOTO)).toThrow(TextureTooLargeError)
	})
})

describe('dispose', () => {
	it('gives the context back to the browser, which keeps only a few', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())

		renderer.dispose()

		expect(fake.textures.size).toBe(0)
		expect(fake.canvas.getContext('webgl2')?.isContextLost()).toBe(true)
	})
})

describe('the split', () => {
	const CROPPED: EditSettings = { values: { exposure: 1 }, grayscale: true, crop: { cx: 0, cy: 0, w: 3, h: 2, angle: 5 } }

	// spec: EDIT-004.16
	it('draws the edit, then the unedited picture in the same crop in the area of the split only', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(CROPPED, viewOf(), { split: { left: 1, top: 0, width: 3, height: 1 } })

		expect(fake.draws.map((draw) => [draw.get('u_exposure'), draw.get('u_grayscale')])).toEqual([[[1], [1]], [[0], [0]]])
		expect(fake.draws[1]?.get('u_cropSize')).toEqual(fake.draws[0]?.get('u_cropSize'))
		// WebGL counts the rows from the bottom.
		expect(fake.scissors).toEqual([null, [1, 1, 3, 1]])
	})

	it('draws once, all edited, without an area', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf(), { split: null })

		expect(fake.scissors).toEqual([null])
	})

	it('does not stay on for the next draw', () => {
		const { fake, renderer } = rendererWith()
		renderer.setSource(sourceOf())
		renderer.draw(EXPOSED, viewOf(), { split: { left: 0, top: 0, width: 2, height: 2 } })
		renderer.draw(EXPOSED, viewOf())

		expect(fake.scissors.at(-1)).toBeNull()
		expect(fake.draws).toHaveLength(3)
	})
})
