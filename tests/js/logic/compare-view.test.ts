// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PaneGeometry } from '../../../src/logic/compare-view.ts'

import { describe, expect, it } from 'vitest'
import { clampView, fitScale, fitView, imageBox, imageSize, maxScale, panView, shiftView, visibleRect, wheelFactor, zoomAt, zoomLevel } from '../../../src/logic/compare-view.ts'

// A 6000 × 4000 photo in an 600 × 500 pane on a screen of one device pixel per CSS pixel.
const GEOMETRY: PaneGeometry = { pane: { width: 600, height: 500 }, image: { width: 6000, height: 4000 }, dpr: 1 }

describe('fitScale', () => {
	// spec: SERIES-010.3
	it('fits the whole photo, the tighter edge deciding', () => {
		expect(fitScale(GEOMETRY)).toBe(0.1)
		expect(fitScale({ ...GEOMETRY, pane: { width: 600, height: 200 } })).toBe(0.05)
	})

	// spec: SERIES-010.3
	it('takes 1 for an empty pane or an image of unknown size', () => {
		expect(fitScale({ ...GEOMETRY, pane: { width: 0, height: 0 } })).toBe(1)
		expect(fitScale({ ...GEOMETRY, image: { width: 0, height: 0 } })).toBe(1)
	})
})

describe('maxScale', () => {
	// spec: SERIES-010.3
	it('stops at 400 % in device pixels, never below fit', () => {
		expect(maxScale(GEOMETRY)).toBe(4)
		expect(maxScale({ ...GEOMETRY, dpr: 2 })).toBe(2)
		expect(maxScale({ ...GEOMETRY, image: { width: 60, height: 40 } })).toBe(10)
	})
})

describe('zoomAt', () => {
	// spec: SERIES-010.1
	it('keeps the image point under the pointer in place', () => {
		const view = zoomAt(fitView(GEOMETRY), GEOMETRY, { x: 450, y: 250 }, 1)
		// At fit the pointer at x 450 shows image x 4500 (the photo fills the width); at 100 % it still does.
		expect(view).toEqual({ scale: 1, cx: 4500 - 150, cy: 2000, fit: false })
	})

	// spec: SERIES-010.3
	it('never goes below fit nor above 400 %', () => {
		expect(zoomAt(fitView(GEOMETRY), GEOMETRY, { x: 300, y: 250 }, 0.01)).toEqual(fitView(GEOMETRY))
		expect(zoomAt(fitView(GEOMETRY), GEOMETRY, { x: 300, y: 250 }, 9).scale).toBe(4)
	})

	// spec: SERIES-010.1
	it('keeps the edges covered when zooming at a corner', () => {
		const view = zoomAt(fitView(GEOMETRY), GEOMETRY, { x: 0, y: 0 }, 1)

		expect(view.cx).toBe(300)
		expect(view.cy).toBe(250)
	})
})

describe('clampView', () => {
	// spec: SERIES-010.1
	it('centres a fitted view and drops its offset', () => {
		expect(clampView({ scale: 0.1, cx: 10, cy: 10, fit: true }, GEOMETRY)).toEqual({ scale: 0.1, cx: 3000, cy: 2000, fit: true })
		expect(clampView({ scale: 0.10001, cx: 10, cy: 10, fit: false }, GEOMETRY)).toEqual(fitView(GEOMETRY))
	})

	// spec: SERIES-010.1
	it('centres an axis on which the photo is smaller than its pane', () => {
		// At 0.12 the photo is 720 × 480: wider than the pane, lower than it.
		expect(clampView({ scale: 0.12, cx: 5900, cy: 10, fit: false }, GEOMETRY)).toEqual({ scale: 0.12, cx: 6000 - 300 / 0.12, cy: 2000, fit: false })
	})
})

describe('panView', () => {
	// spec: SERIES-010.1
	it('moves the photo with the pointer, in image pixels by its scale', () => {
		const zoomed = { scale: 1, cx: 3000, cy: 2000, fit: false }

		expect(panView(zoomed, GEOMETRY, 100, -50)).toEqual({ scale: 1, cx: 2900, cy: 2050, fit: false })
	})

	// spec: SERIES-010.1
	it('leaves a fitted photo where it is', () => {
		expect(panView(fitView(GEOMETRY), GEOMETRY, 100, 100)).toEqual(fitView(GEOMETRY))
	})
})

describe('shiftView', () => {
	// spec: SERIES-010.1
	it('moves the view by a share of the photo, clamped', () => {
		const zoomed = { scale: 1, cx: 3000, cy: 2000, fit: false }

		expect(shiftView(zoomed, GEOMETRY, 0.1, -0.1)).toEqual({ scale: 1, cx: 3600, cy: 1600, fit: false })
		expect(shiftView(zoomed, GEOMETRY, 1, 1)).toEqual({ scale: 1, cx: 5700, cy: 3750, fit: false })
	})
})

describe('imageBox', () => {
	// spec: SERIES-010.1
	it('places the scaled photo so that the view centre is at the pane centre', () => {
		expect(imageBox(fitView(GEOMETRY), GEOMETRY)).toEqual({ left: 0, top: 50, width: 600, height: 400 })
		expect(imageBox({ scale: 1, cx: 300, cy: 250, fit: false }, GEOMETRY)).toEqual({ left: 0, top: 0, width: 6000, height: 4000 })
	})
})

describe('visibleRect', () => {
	// spec: SERIES-010.1
	it('gives the visible part as shares of the photo for the position navigator', () => {
		expect(visibleRect({ scale: 1, cx: 300, cy: 250, fit: false }, GEOMETRY)).toEqual({ x: 0, y: 0, width: 0.1, height: 0.125 })
		expect(visibleRect(fitView(GEOMETRY), GEOMETRY)).toEqual({ x: 0, y: 0, width: 1, height: 1 })
	})
})

describe('zoomLevel', () => {
	// spec: SERIES-010.3
	it('counts device pixels per image pixel', () => {
		expect(zoomLevel({ scale: 0.5, cx: 0, cy: 0, fit: false }, { ...GEOMETRY, dpr: 2 })).toBe(1)
	})
})

describe('wheelFactor', () => {
	// spec: SERIES-010.3
	it('zooms in on a wheel turned up, faster for a trackpad pinch, a line as 16 pixels', () => {
		expect(wheelFactor(-100, 0, false)).toBeCloseTo(Math.exp(0.18))
		expect(wheelFactor(100, 0, true)).toBeCloseTo(Math.exp(-1))
		expect(wheelFactor(-3, 1, false)).toBeCloseTo(Math.exp(3 * 16 * 0.0018))
	})
})

describe('imageSize', () => {
	// spec: SERIES-010.3
	it('takes the listing size, turned to the preview\'s orientation', () => {
		expect(imageSize({ width: 6000, height: 4000 }, null)).toEqual({ width: 6000, height: 4000 })
		expect(imageSize({ width: 6000, height: 4000 }, { width: 683, height: 1024 })).toEqual({ width: 4000, height: 6000 })
		expect(imageSize({ width: 6000, height: 4000 }, { width: 1024, height: 683 })).toEqual({ width: 6000, height: 4000 })
	})

	// spec: SERIES-010.3
	it('scales the preview to the loupe tier without a listing size, else takes the loupe tier in 3:2', () => {
		expect(imageSize({ width: null, height: 4000 }, { width: 512, height: 1024 })).toEqual({ width: 2048, height: 4096 })
		expect(imageSize({ width: null, height: null }, null)).toEqual({ width: 4096, height: 4096 * 2 / 3 })
	})
})
