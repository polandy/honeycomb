// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { CROP_CENTRE, cropImageSize, cropStyle, panCrop } from '../../../src/logic/compare-crop.ts'
import { LOUPE_TIER } from '../../../src/logic/image-tiers.ts'

const TILE = { width: 400, height: 300 }
const IMAGE = { width: 3000, height: 2000 }

describe('panCrop', () => {
	// spec: SERIES-001.33
	it('moves the spot against the drag, by the share of the hidden part the drag covers', () => {
		const spot = panCrop(CROP_CENTRE, -260, 170, TILE, IMAGE)

		expect(spot.x).toBeCloseTo(0.5 + 260 / (3000 - 400))
		expect(spot.y).toBeCloseTo(0.5 - 170 / (2000 - 300))
	})

	// spec: SERIES-001.33
	it('stops at the image\'s edges', () => {
		expect(panCrop({ x: 0.99, y: 0.01 }, -9999, 9999, TILE, IMAGE)).toEqual({ x: 1, y: 0 })
		expect(panCrop({ x: 0.01, y: 0.99 }, 9999, -9999, TILE, IMAGE)).toEqual({ x: 0, y: 1 })
	})

	// spec: SERIES-001.33
	it('keeps an axis where the image is no larger than the tile, so nothing divides by zero', () => {
		expect(panCrop({ x: 0.3, y: 0.7 }, 50, 50, { width: 3000, height: 2000 }, IMAGE)).toEqual({ x: 0.3, y: 0.7 })
		expect(panCrop(CROP_CENTRE, 50, 50, { width: 4000, height: 300 }, IMAGE).x).toBe(0.5)
	})
})

describe('cropStyle', () => {
	// spec: SERIES-001.33
	it('shows the image at its own pixel size, the spot in the same place of every tile', () => {
		expect(cropStyle({ x: 0.25, y: 1 }, IMAGE)).toEqual({ backgroundSize: '3000px 2000px', backgroundPosition: '25% 100%' })
	})
})

describe('the size of a crop', () => {
	// spec: SERIES-001.33
	it('is the loupe tier\'s long edge where the listing has no size', () => {
		expect(cropImageSize({ width: 6000, height: 4000 })).toEqual({ width: 6000, height: 4000 })
		expect(cropImageSize({ width: null, height: null })).toEqual({ width: LOUPE_TIER, height: LOUPE_TIER * 2 / 3 })
	})
})
