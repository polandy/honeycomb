// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CanvasDom } from '../../src/series/compare-analysis.ts'

import { describe, expect, it } from 'vitest'
import { analysePreview, paintClipping, paintPeaking } from '../../src/series/compare-analysis.ts'

/** A fake 2D context that records the calls the analysis makes. */
function fakeContext(pixels: Uint8ClampedArray, calls: string[]) {
	return {
		globalCompositeOperation: 'source-over',
		fillStyle: '',
		drawImage: (_source: unknown, x: number, y: number) => calls.push(`drawImage ${x},${y}`),
		getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: pixels }),
		createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
		putImageData: (image: { data: Uint8ClampedArray }) => calls.push(`putImageData ${[...image.data].join(' ')}`),
		fillRect: function(this: { fillStyle: string, globalCompositeOperation: string }) {
			calls.push(`fillRect ${this.fillStyle} ${this.globalCompositeOperation}`)
		},
	}
}

/** A fake canvas with the given context, or none. */
function fakeCanvas(context: ReturnType<typeof fakeContext> | null): HTMLCanvasElement {
	return Object.assign(document.createElement('canvas'), { getContext: () => context })
}

/** A dom whose image is `width` × `height` and whose canvases draw `pixels`, or have no context. */
function fakeDom(pixels: Uint8ClampedArray, calls: string[], width = 2, height = 1, withContext = true): CanvasDom {
	return {
		createCanvas: () => fakeCanvas(withContext ? fakeContext(pixels, calls) : null),
		// cast: the analysis reads only the natural size
		loadImage: async (url) => {
			calls.push(`load ${url}`)
			return { naturalWidth: width, naturalHeight: height } as HTMLImageElement
		},
	}
}

describe('analysePreview', () => {
	// spec: SERIES-010.12
	it('reads the preview at its natural size and returns its histogram and clipping masks', async () => {
		const calls: string[] = []
		const pixels = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255])

		const analysis = await analysePreview('/image/1/1024', fakeDom(pixels, calls))

		expect(calls).toEqual(['load /image/1/1024', 'drawImage 0,0'])
		expect(analysis.histogram.highlights).toBe(50)
		expect(analysis.histogram.shadows).toBe(50)
		expect(analysis.clipping.width).toBe(2)
		expect(analysis.clipping.height).toBe(1)
	})

	// spec: SERIES-010.12
	it('fails loud when the browser has no 2D canvas', async () => {
		await expect(analysePreview('/image/1/1024', fakeDom(new Uint8ClampedArray(), [], 2, 1, false))).rejects.toThrow('No 2D canvas to read the preview')
	})
})

describe('paintClipping', () => {
	const clipping = { width: 1, height: 1, highlights: new Uint8ClampedArray([0, 0, 0, 255]), shadows: new Uint8ClampedArray([0, 0, 0, 0]) }

	// spec: SERIES-010.12
	it('tints each mask in its colour where it is opaque and draws both onto the target', () => {
		const calls: string[] = []
		const target = fakeCanvas(fakeContext(new Uint8ClampedArray(), calls))

		paintClipping(target, clipping, { highlights: 'red', shadows: 'blue' }, fakeDom(new Uint8ClampedArray(), calls))

		expect([target.width, target.height]).toEqual([1, 1])
		expect(calls).toEqual([
			'putImageData 0 0 0 255',
			'fillRect red source-in',
			'drawImage 0,0',
			'putImageData 0 0 0 0',
			'fillRect blue source-in',
			'drawImage 0,0',
		])
	})

	// spec: SERIES-010.12
	it('leaves the target blank without a 2D context', () => {
		const calls: string[] = []

		paintClipping(fakeCanvas(null), clipping, { highlights: 'red', shadows: 'blue' }, fakeDom(new Uint8ClampedArray(), calls))
		paintClipping(fakeCanvas(fakeContext(new Uint8ClampedArray(), calls)), clipping, { highlights: 'red', shadows: 'blue' }, fakeDom(new Uint8ClampedArray(), calls, 1, 1, false))

		expect(calls).toEqual([])
	})
})

describe('paintPeaking', () => {
	const edges = { width: 2, height: 1, mask: new Uint8Array([255, 0]), share: 0.5 }

	// spec: SERIES-010.16
	it('tints the marked pixels in the colour and leaves the others clear', () => {
		const calls: string[] = []
		const target = fakeCanvas(fakeContext(new Uint8ClampedArray(), calls))

		paintPeaking(target, edges, 'green')

		expect([target.width, target.height]).toEqual([2, 1])
		expect(calls).toEqual(['putImageData 0 0 0 255 0 0 0 0', 'fillRect green source-in'])
	})

	// spec: SERIES-010.16
	it('leaves the target blank without a 2D context', () => {
		const target = fakeCanvas(null)

		paintPeaking(target, edges, 'green')

		expect([target.width, target.height]).toEqual([2, 1])
	})
})
