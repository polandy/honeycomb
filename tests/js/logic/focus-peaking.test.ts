// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { drawnPart, EDGE_THRESHOLD, edgeMask, partDisplay, peakingSkipped, PEAKING_MIN_PIXELS, previewMegapixels, sharperHint } from '../../../src/logic/focus-peaking.ts'

/** A grey RGBA image whose columns from `step` on have the value `high`, the others 0. */
function stepImage(width: number, height: number, step: number, high: number): Uint8ClampedArray {
	const rgba = new Uint8ClampedArray(width * height * 4)
	for (let y = 0; y < height; y++) {
		for (let x = step; x < width; x++) {
			rgba.fill(high, (y * width + x) * 4, (y * width + x) * 4 + 3)
		}
	}
	return rgba
}

/** The marked pixels of a mask as "x,y". */
const marked = (mask: Uint8Array, width: number) => [...mask.keys()].filter((index) => mask[index] !== 0).map((index) => `${index % width},${Math.floor(index / width)}`)

describe('edgeMask', () => {
	// spec: SERIES-010.16
	it('marks exactly the pixels beside a step, never the border, with their share', () => {
		const edges = edgeMask(stepImage(6, 4, 3, 255), 6, 4)

		expect(edges.width).toBe(6)
		expect(edges.height).toBe(4)
		expect(marked(edges.mask, 6)).toEqual(['2,1', '3,1', '2,2', '3,2'])
		expect(edges.mask[6 + 2]).toBe(255)
		expect(edges.share).toBe(4 / 24)
	})

	// spec: SERIES-010.16
	it('marks nothing on a flat image', () => {
		const edges = edgeMask(stepImage(5, 5, 0, 128), 5, 5)

		expect(marked(edges.mask, 5)).toEqual([])
		expect(edges.share).toBe(0)
	})

	// spec: SERIES-010.16
	it('marks a step only when its Sobel magnitude exceeds the threshold', () => {
		expect(EDGE_THRESHOLD).toBe(90)
		// A step of d gives |gx| = 4 d: 88 stays below, 92 exceeds.
		expect(edgeMask(stepImage(4, 3, 2, 22), 4, 3).share).toBe(0)
		expect(marked(edgeMask(stepImage(4, 3, 2, 23), 4, 3).mask, 4)).toEqual(['1,1', '2,1'])
	})

	// spec: SERIES-010.16
	it('marks a horizontal step too', () => {
		const rgba = new Uint8ClampedArray(4 * 4 * 4)
		rgba.fill(255, 2 * 4 * 4)

		expect(marked(edgeMask(rgba, 4, 4).mask, 4)).toEqual(['1,1', '2,1', '1,2', '2,2'])
	})
})

describe('drawnPart', () => {
	// spec: SERIES-010.17
	it('draws a tenth of a 6000 px photo at its 600 px, below the 800 px pane', () => {
		expect(drawnPart({ x: 0.45, y: 0.45, width: 0.1, height: 0.1 }, { width: 6000, height: 4000 }, { width: 800, height: 534 }))
			.toEqual({ sx: 2700, sy: 1800, sw: 600, sh: 400, width: 600, height: 400 })
	})

	// spec: SERIES-010.17
	it('scales the whole photo at Fit down to the displayed size', () => {
		expect(drawnPart({ x: 0, y: 0, width: 1, height: 1 }, { width: 6000, height: 4000 }, { width: 800, height: 600 }))
			.toEqual({ sx: 0, sy: 0, sw: 6000, sh: 4000, width: 800, height: 533 })
	})

	// spec: SERIES-010.17
	it('keeps the part inside the photo and at least 3 pixels a side', () => {
		expect(drawnPart({ x: 0.999, y: 0, width: 0.1, height: 0.0001 }, { width: 1000, height: 1000 }, { width: 1, height: 1 }))
			.toEqual({ sx: 999, sy: 0, sw: 1, sh: 1, width: 3, height: 3 })
	})
})

describe('partDisplay', () => {
	// spec: SERIES-010.17
	it('is the visible part on screen in device pixels', () => {
		const geometry = { pane: { width: 400, height: 300 }, image: { width: 6000, height: 4000 }, dpr: 2 }

		expect(partDisplay({ scale: 0.5, cx: 3000, cy: 2000, fit: false }, geometry)).toEqual({ width: 800, height: 600 })
		expect(partDisplay({ scale: 400 / 6000, cx: 3000, cy: 2000, fit: true }, geometry)).toEqual({ width: 800, height: 533 })
	})
})

describe('peakingSkipped', () => {
	// spec: SERIES-010.19
	it('skips a RAW-only preview under 2 MP, never a JPEG of the same size', () => {
		expect(PEAKING_MIN_PIXELS).toBe(2_000_000)
		expect(peakingSkipped(true, { width: 600, height: 400 })).toBe(true)
		expect(peakingSkipped(true, { width: 1999, height: 1000 })).toBe(true)
		expect(peakingSkipped(true, { width: 2000, height: 1000 })).toBe(false)
		expect(peakingSkipped(false, { width: 600, height: 400 })).toBe(false)
	})

	// spec: SERIES-010.19
	it('names the preview in megapixels with one decimal', () => {
		expect(previewMegapixels(240_000)).toBe('0.2')
		expect(previewMegapixels(1_960_000)).toBe('2.0')
		expect(previewMegapixels(10_000)).toBe('0.0')
	})
})

describe('sharperHint', () => {
	// spec: SERIES-010.18
	it('names the side at least 5 % ahead with the rounded percentage', () => {
		expect(sharperHint([112, 100])).toEqual({ kind: 'sharper', side: 0, percent: 12 })
		expect(sharperHint([100, 105])).toEqual({ kind: 'sharper', side: 1, percent: 5 })
		expect(sharperHint([100, 212.6])).toEqual({ kind: 'sharper', side: 1, percent: 113 })
	})

	// spec: SERIES-010.18
	it('says even when closer than 5 % or both are 0', () => {
		expect(sharperHint([100, 104.9])).toEqual({ kind: 'even' })
		expect(sharperHint([100, 100])).toEqual({ kind: 'even' })
		expect(sharperHint([0, 0])).toEqual({ kind: 'even' })
	})

	// spec: SERIES-010.18
	it('gives no percentage against 0', () => {
		expect(sharperHint([0, 3])).toEqual({ kind: 'sharper', side: 1, percent: null })
	})

	// spec: SERIES-010.18
	it('shows nothing while a value is missing', () => {
		expect(sharperHint([null, 100])).toBeNull()
		expect(sharperHint([100, null])).toBeNull()
	})
})
