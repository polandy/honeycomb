// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { RenderLimit } from '../../../src/logic/edit/export-size.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'
import type { DisplayTurn } from '../../../src/logic/orientation.ts'

import { describe, expect, it, vi } from 'vitest'
import { photoSources, releaseSource } from '../../../src/edit/photo-source.ts'
import { displayTurn } from '../../../src/logic/orientation.ts'
import { photo, sourceNamed, squareLimit } from './edit-fakes.ts'

const NO_TURN: DisplayTurn = { css: '', swapsAxes: false }

/** An image element as the browser decoded it. */
const imageOf = (width: number, height: number) => Object.defineProperties(document.createElement('img'), { naturalWidth: { value: width }, naturalHeight: { value: height } })

/** Sources over an image of the size; the turned copies are recorded. */
function sources({ natural = [300, 200], turn = NO_TURN }: { natural?: [number, number], turn?: DisplayTurn } = {}) {
	const loaded: string[] = []
	const turns: DisplayTurn[] = []
	const drawn: Size[] = []
	const image = imageOf(...natural)
	const photos = photoSources({
		imageUrl: (fileId, size) => `/${fileId}/${size}`,
		turnOf: () => turn,
		loadImage: async (url) => {
			loaded.push(url)
			return image
		},
		turnImage: async (_image, asked, size) => {
			turns.push(asked)
			drawn.push(size)
			return { width: 200, height: 300, close: () => undefined }
		},
		sourceOf: (pixels, size) => ({ ...sourceNamed('x', [], size), pixels }),
	})
	return { photos, loaded, turns, drawn, image }
}

describe('the pixels Edit works on', () => {
	it('are the loupe\'s own tiers', () => {
		const { photos } = sources()

		expect([photos.urlOf(photo(1), 'preview'), photos.urlOf(photo(1), 'loupe'), photos.fullUrlOf(photo(1))]).toEqual(['/1/1024', '/1/4096', '/1/0'])
	})

	// spec: XMP-001.40
	it('are upright, with the full size of the photo as shown', async () => {
		const { photos, image, turns } = sources()
		const picture = photo(1, { width: 6000, height: 4000 })

		const source = await photos.load(picture, '/1/1024', photos.orientationOf(picture))

		expect(source).toMatchObject({ kind: 'rendered', width: 6000, height: 4000 })
		expect(source.pixels).toBe(image)
		expect(turns).toEqual([])
	})

	// spec: XMP-001.40
	it.each([1, 2, 3, 4, 5, 6, 7, 8])('find the orientation %i the loupe shows from its turn', (orientation) => {
		for (const own of [1, 6]) {
			const { photos } = sources({ turn: displayTurn(orientation, own) })

			expect(photos.orientationOf(photo(1, { orientation: own }))).toBe(orientation)
		}
	})

	// spec: XMP-001.40
	it('are turned where the user turned the photo, the stored size swapped', async () => {
		const turn = displayTurn(6, 1)
		const { photos, turns } = sources({ turn })
		const picture = photo(1, { width: 6000, height: 4000 })

		const source = await photos.load(picture, '/1/1024', photos.orientationOf(picture))

		expect(turns).toEqual([turn])
		expect(source).toMatchObject({ width: 4000, height: 6000, pixels: { width: 200 } })
		expect(await photos.sizeOf(picture)).toEqual({ width: 6000, height: 4000 })
	})

	// spec: EDIT-008.4
	it.each([
		['kept within the limit', 1, squareLimit(300), []],
		['kept above the area alone, as no canvas is drawn', 1, { edge: 300, area: 15000 }, []],
		['drawn no larger than the limit', 1, squareLimit(150), [{ width: 150, height: 100 }]],
		['turned at their own size within the limit', 6, squareLimit(300), [{ width: 200, height: 300 }]],
		['turned and drawn no larger than the limit', 6, squareLimit(150), [{ width: 100, height: 150 }]],
		['turned and drawn within the area', 6, { edge: 300, area: 15000 }, [{ width: 100, height: 150 }]],
	])('are %s', async (_what, orientation, limit, expected) => {
		const { photos, drawn } = sources({ turn: displayTurn(orientation, 1) })
		const picture = photo(1, { width: 6000, height: 4000 })

		await photos.load(picture, 'blob:1', orientation, limit)

		expect(drawn).toEqual(expected)
	})

	it('give a photo without a listed size the shape of its preview at the loupe\'s tier, as it is stored', async () => {
		const { photos, loaded } = sources({ natural: [200, 300] })
		const picture = photo(1, { orientation: 6 })

		expect(await photos.sizeOf(picture)).toEqual({ width: 4096, height: 4096 * 2 / 3 })
		expect(loaded).toEqual(['/1/1024'])
		expect(await photos.load(picture, '/1/1024', 6)).toMatchObject({ width: 4096 * 2 / 3, height: 4096 })
	})
})

describe('releaseSource', () => {
	it('closes a bitmap and leaves an image element alone', () => {
		const closed: string[] = []
		releaseSource(sourceNamed('a', closed))
		const { image } = sources()

		expect(() => releaseSource({ ...sourceNamed('b', closed), pixels: image })).not.toThrow()
		expect(closed).toEqual(['a'])
	})
})

describe('the browser\'s own loader', () => {
	/** Loads a 300 × 200 px image through the real draw; the canvas calls are recorded. */
	async function drawnBy(orientation: number, limit?: RenderLimit) {
		const drawn: unknown[][] = []
		const context = { setTransform: (...args: unknown[]) => drawn.push(args), drawImage: (...args: unknown[]) => drawn.push(args.slice(1)) }
		const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
		const bitmaps: HTMLCanvasElement[] = []
		vi.stubGlobal('createImageBitmap', async (canvas: HTMLCanvasElement) => {
			bitmaps.push(canvas)
			return { width: canvas.width, height: canvas.height, close: () => undefined }
		})
		try {
			const photos = photoSources({ imageUrl: () => '', turnOf: () => displayTurn(orientation, 1), loadImage: async () => imageOf(300, 200), sourceOf: (pixels, size) => ({ ...sourceNamed('x', [], size), pixels }) })
			const { pixels } = await photos.load(photo(1), '', orientation, limit)
			return { pixels, drawn, bitmaps }
		} finally {
			getContext.mockRestore()
			vi.unstubAllGlobals()
		}
	}

	it('draws the turn on a canvas of the turned size', async () => {
		const { pixels, drawn, bitmaps } = await drawnBy(6)

		expect(pixels).toMatchObject({ width: 200, height: 300 })
		expect(drawn).toEqual([[0, 1, -1, 0, 100, 150], [-150, -100]])
		expect(bitmaps).toHaveLength(1)
	})

	// spec: EDIT-008.4
	it.each([
		['unturned', 1, { width: 150, height: 100 }, [0.5, 0, 0, 0.5, 75, 50]],
		['turned', 6, { width: 100, height: 150 }, [0, 0.5, -0.5, 0, 50, 75]],
	])('draws the whole picture scaled down to the limit, %s', async (_what, orientation, size, transform) => {
		const { pixels, drawn } = await drawnBy(orientation, squareLimit(150))

		expect(pixels).toMatchObject(size)
		expect(drawn).toEqual([transform, [-150, -100]])
	})
})
