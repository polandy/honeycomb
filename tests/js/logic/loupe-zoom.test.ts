// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { FIT, fitSize, fullScale, isZoomed, panBy, pinchZoom, refitZoom, spotOf, toggleZoom, zoomAt, zoomPercent } from '../../../src/logic/loupe-zoom.ts'

const STAGE = { width: 1000, height: 800 }
const FITTED = { width: 1000, height: 500 }

describe('fitSize', () => {
	it('fits a landscape photo to the stage width and a portrait one to its height', () => {
		expect(fitSize(2, STAGE)).toEqual({ width: 1000, height: 500 })
		expect(fitSize(0.5, STAGE)).toEqual({ width: 400, height: 800 })
	})
})

describe('fullScale', () => {
	// spec: LOUPE-001.7
	it('is the scale at which one image pixel is one device pixel', () => {
		expect(fullScale(6000, FITTED, 2)).toBe(3)
	})

	it('is never below fit', () => {
		expect(fullScale(800, FITTED, 1)).toBe(1)
	})

	it('measures the long edge of a portrait photo too', () => {
		expect(fullScale(4000, { width: 400, height: 800 }, 1)).toBe(5)
	})
})

describe('zoomAt', () => {
	it('keeps the point under the finger where it was', () => {
		const zoom = zoomAt(FIT, { x: 200, y: 100 }, 2, 4, FITTED, STAGE)

		expect(zoom.scale).toBe(2)
		expect(zoom.x).toBe(-200)
		expect(zoom.y).toBe(-100)
	})

	it('clamps the scale between fit and the largest scale', () => {
		expect(zoomAt(FIT, { x: 0, y: 0 }, 9, 3, FITTED, STAGE).scale).toBe(3)
		expect(zoomAt(FIT, { x: 0, y: 0 }, 0.5, 3, FITTED, STAGE)).toEqual(FIT)
	})

	it('never pans an edge of the photo into the stage', () => {
		const zoom = zoomAt(FIT, { x: 500, y: 400 }, 2, 4, FITTED, STAGE)

		expect(zoom.x).toBe(-500)
		expect(zoom.y).toBe(-100)
	})
})

describe('panBy', () => {
	it('moves the photo with the finger, within its edges', () => {
		const zoomed = { scale: 2, x: 0, y: 0 }

		expect(panBy(zoomed, 30, -20, FITTED, STAGE)).toEqual({ scale: 2, x: 30, y: -20 })
		expect(panBy(zoomed, 900, 900, FITTED, STAGE)).toEqual({ scale: 2, x: 500, y: 100 })
	})
})

describe('pinchZoom', () => {
	it('scales by the change of finger distance around the pinch centre', () => {
		const zoom = pinchZoom(FIT, { x: 100, y: 0, distance: 100 }, { x: 100, y: 0, distance: 200 }, 4, FITTED, STAGE)

		expect(zoom).toEqual({ scale: 2, x: -100, y: 0 })
	})

	it('follows the centre as both fingers move', () => {
		const zoom = pinchZoom({ scale: 2, x: 0, y: 0 }, { x: 0, y: 0, distance: 100 }, { x: 40, y: 10, distance: 100 }, 4, FITTED, STAGE)

		expect(zoom).toEqual({ scale: 2, x: 40, y: 10 })
	})

	it('treats two fingers on one spot as no change', () => {
		expect(pinchZoom(FIT, { x: 0, y: 0, distance: 0 }, { x: 0, y: 0, distance: 0 }, 4, FITTED, STAGE)).toEqual(FIT)
	})
})

describe('toggleZoom', () => {
	it('zooms to the largest scale at the point and back to fit', () => {
		const zoomed = toggleZoom(FIT, { x: 0, y: 0 }, 3, FITTED, STAGE)

		expect(zoomed.scale).toBe(3)
		expect(isZoomed(zoomed)).toBe(true)
		expect(toggleZoom(zoomed, { x: 0, y: 0 }, 3, FITTED, STAGE)).toEqual(FIT)
	})

	// spec: SERIES-007.7
	it('centres the spot of the photo as far as its edges allow', () => {
		expect(toggleZoom(FIT, { x: 50, y: -20 }, 3, FITTED, STAGE)).toEqual({ scale: 3, x: -150, y: 60 })
		expect(toggleZoom(FIT, { x: -450, y: -225 }, 3, FITTED, STAGE)).toEqual({ scale: 3, x: 1000, y: 350 })
	})

	it('treats a scale barely above fit as fit', () => {
		expect(isZoomed({ scale: 1.01, x: 0, y: 0 })).toBe(false)
	})
})

describe('refitZoom', () => {
	const from = { fitted: FITTED, maxScale: 3, stage: STAGE }

	// spec: LOUPE-001.49
	it('keeps the percentage and the spot of the photo at the new size', () => {
		const half = { fitted: { width: 500, height: 250 }, maxScale: 6, stage: { width: 500, height: 400 } }

		expect(refitZoom({ scale: 1.5, x: 90, y: -30 }, from, half)).toEqual({ scale: 3, x: 90, y: -30 })
	})

	// spec: LOUPE-001.49
	it('moves no edge of the photo into the larger stage', () => {
		const double = { fitted: { width: 2000, height: 1000 }, maxScale: 1.5, stage: { width: 2000, height: 1600 } }

		expect(refitZoom({ scale: 3, x: 1000, y: 350 }, from, double)).toEqual({ scale: 1.5, x: 500, y: 0 })
	})

	// spec: LOUPE-001.49
	it('leaves a spot carried from another photo beyond the edges as it is', () => {
		expect(refitZoom({ scale: 3, x: 1200, y: 350 }, from, from)).toEqual({ scale: 3, x: 1200, y: 350 })
	})

	// spec: LOUPE-001.49
	it.each([
		['within the edges', 0],
		['carried beyond them', 1200],
	])('fits a photo whose percentage the new stage shows smaller than fit, its spot %s', (_title, x) => {
		const double = { fitted: { width: 2000, height: 1000 }, maxScale: 1.5, stage: { width: 2000, height: 1600 } }

		expect(refitZoom({ scale: 1.5, x, y: 0 }, from, double)).toEqual(FIT)
	})

	// spec: LOUPE-001.49
	it('leaves a fitted photo fitted, and fits one the new stage shows at 100 %', () => {
		expect(refitZoom(FIT, from, { fitted: FITTED, maxScale: 6, stage: STAGE })).toEqual(FIT)
		expect(refitZoom({ scale: 3, x: 10, y: 10 }, from, { fitted: { width: 3000, height: 1500 }, maxScale: 1, stage: { width: 3000, height: 2400 } })).toEqual(FIT)
	})
})

describe('zoomPercent', () => {
	it('is the share of the full image shown, rounded', () => {
		expect(zoomPercent({ scale: 1.5, x: 0, y: 0 }, 3)).toBe(50)
	})
})

describe('spotOf', () => {
	// spec: SERIES-007.7
	it('turns fractions of the photo into a spot from the fitted photo\'s middle', () => {
		expect(spotOf({ x: 0.0625, y: 0.0625 }, FITTED)).toEqual({ x: -437.5, y: -218.75 })
		expect(spotOf({ x: 0.5, y: 0.5 }, FITTED)).toEqual({ x: 0, y: 0 })
	})
})
