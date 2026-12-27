// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { EXPORT_QUALITIES, exportSize, offeredSizes } from '../../../../src/logic/edit/export-size.ts'
import { orientedSize, turn } from '../../../../src/logic/edit/geometry.ts'

const NO_LIMIT = { edge: Infinity, area: Infinity }
/** A device whose largest canvas is a square of the edge. */
const square = (edge: number) => ({ edge, area: edge ** 2 })
const PHOTO = { width: 6000, height: 4000 }

/** A crop of a size in the middle of the photo. */
function crop(w: number, h: number): Crop {
	return { cx: 0, cy: 0, w, h, angle: 0 }
}

describe('EXPORT_QUALITIES', () => {
	it('holds the three JPEG qualities', () => {
		expect(EXPORT_QUALITIES).toEqual({ best: 95, high: 90, small: 80 })
	})
})

describe('exportSize', () => {
	// spec: EDIT-008.4
	it.each([
		['the whole photo', null, null, { width: 6000, height: 4000 }],
		['the whole photo at 2560', null, 2560, { width: 2560, height: 1707 }],
		['a crop', crop(3000, 1500), null, { width: 3000, height: 1500 }],
		['a crop at 1600', crop(3000, 1500), 1600, { width: 1600, height: 800 }],
		['a portrait crop at 1600', crop(1500, 3000), 1600, { width: 800, height: 1600 }],
		['a crop below the wanted edge', crop(1000, 500), 1600, { width: 1000, height: 500 }],
		['a crop of broken pixels', crop(3000.6, 1500.9), null, { width: 3000, height: 1500 }],
		['a crop a rounding error below whole pixels', crop(2999.9999999999, 1500), null, { width: 3000, height: 1500 }],
	])('gives %s its pixels', (_case, frame, longEdge, size) => {
		expect(exportSize(PHOTO, frame, longEdge, NO_LIMIT)).toEqual(size)
	})

	// spec: EDIT-008.4
	it('swaps the edges with a quarter turn', () => {
		const frame = crop(3000, 1500)
		expect(exportSize(orientedSize(PHOTO, 6), null, 1600, NO_LIMIT)).toEqual({ width: 1067, height: 1600 })
		expect(exportSize(orientedSize(PHOTO, 6), turn(frame, 'right'), null, NO_LIMIT)).toEqual({ width: 1500, height: 3000 })
	})

	// spec: EDIT-008.4
	it.each([4096, 4096.7])('caps Original at the limit %d and keeps the aspect within a pixel', (limit) => {
		const size = exportSize({ width: 7008, height: 4672 }, null, null, square(limit))

		expect(size.width).toBe(4096)
		expect(Math.abs(size.height - 4096 * 4672 / 7008)).toBeLessThanOrEqual(1)
	})

	// spec: EDIT-008.4
	it.each([
		[{ width: 1, height: 1 }, null, { width: 1, height: 1 }],
		[{ width: 1, height: 1 }, 1600, { width: 1, height: 1 }],
		[{ width: 10000, height: 100 }, 1600, { width: 1600, height: 16 }],
		[{ width: 10000, height: 2 }, 1600, { width: 1600, height: 1 }],
	])('gives %j at %s no zero edge', (source, longEdge, size) => {
		expect(exportSize(source, null, longEdge, NO_LIMIT)).toEqual(size)
	})

	// spec: EDIT-008.4
	it.each([
		['by the area alone', { width: 6000, height: 4000 }, { edge: 16384, area: 6_000_000 }, { width: 3000, height: 2000 }],
		['by the edge alone', { width: 6000, height: 1000 }, { edge: 3000, area: 6_000_000 }, { width: 3000, height: 500 }],
		['by the tighter of both', { width: 6000, height: 4000 }, { edge: 4500, area: 6_000_000 }, { width: 3000, height: 2000 }],
		['not at exactly the area', { width: 5760, height: 5760 }, { edge: 16384, area: 5760 ** 2 }, { width: 5760, height: 5760 }],
	])('caps Original %s', (_case, source, limit, size) => {
		expect(exportSize(source, null, null, limit)).toEqual(size)
	})

	// spec: EDIT-008.4
	it.each([
		[{ width: 7728, height: 5152 }, 4096 ** 2],
		[{ width: 8000, height: 4200 }, 4096 ** 2],
		[{ width: 9999, height: 7777 }, 8192 ** 2],
		[{ width: 101, height: 99 }, 5000],
	])('never rounds %j above an area of %d, and stays within two pixels of it', (source, area) => {
		const { width, height } = exportSize(source, null, null, { edge: 16384, area })

		expect(width * height).toBeLessThanOrEqual(area)
		expect((width + 2) * (height + 2)).toBeGreaterThan(area)
	})

	it('gives an empty crop one pixel', () => {
		expect(exportSize(PHOTO, crop(0, 0), 1600, NO_LIMIT)).toEqual({ width: 1, height: 1 })
	})
})

describe('offeredSizes', () => {
	// spec: EDIT-008.4
	it('offers every size of a large photo with its pixels', () => {
		expect(offeredSizes(PHOTO, null, NO_LIMIT)).toEqual([
			{ id: 'original', size: { width: 6000, height: 4000 } },
			{ id: '2560', size: { width: 2560, height: 1707 } },
			{ id: '1600', size: { width: 1600, height: 1067 } },
		])
	})

	// spec: EDIT-008.4
	it.each([
		['a photo of exactly 2560', { width: 2560, height: 1707 }, null, NO_LIMIT, ['original', '1600']],
		['a photo of 2561', { width: 2561, height: 1707 }, null, NO_LIMIT, ['original', '2560', '1600']],
		['a portrait photo of 1600', { width: 1000, height: 1600 }, null, NO_LIMIT, ['original']],
		['a small crop of a large photo', PHOTO, crop(2000, 1000), NO_LIMIT, ['original', '1600']],
		['a device that renders 2048', PHOTO, null, square(2048), ['original', '1600']],
		['a photo of one pixel', { width: 1, height: 1 }, null, NO_LIMIT, ['original']],
	])('offers %s no larger size', (_case, source, frame, limit, ids) => {
		expect(offeredSizes(source, frame, limit).map(({ id }) => id)).toEqual(ids)
	})

	// spec: EDIT-008.4
	it('shows the size the device can render as Original', () => {
		expect(offeredSizes(PHOTO, null, square(3000))[0]).toEqual({ id: 'original', size: { width: 3000, height: 2000 } })
	})
})
