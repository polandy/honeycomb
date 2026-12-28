// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Crop, EditSettings } from '../../../../src/logic/edit/schema.ts'

import { describe, expect, it } from 'vitest'
import { fullCrop } from '../../../../src/logic/edit/geometry.ts'
import { sourceTier, thumbKey, thumbSize } from '../../../../src/logic/edit/thumb-key.ts'

const RENDERED = { kind: 'rendered' } as const
const edit = (values: EditSettings['values'], fields: Partial<EditSettings> = {}) => ({ settings: { values, grayscale: false, crop: null, ...fields }, source: RENDERED })
const FACTS = { fileId: 7, etag: 'a', edit: edit({ exposure: 1 }), orientation: 1, tier: 256, pipelineVersion: 1, sourcePart: 'rendered' } as const
const KEY = thumbKey(FACTS)
const LANDSCAPE = { width: 6000, height: 4000 }
const TIERS = [256, 1024] as const
const crop = (w: number, h: number): Crop => ({ cx: 0, cy: 0, w, h, angle: 0 })

describe('the key of an edited thumbnail', () => {
	// spec: EDIT-007.8
	it.each([
		['photo', { fileId: 8 }],
		['etag', { etag: 'b' }],
		['orientation', { orientation: 6 }],
		['tier', { tier: 1024 }],
		['pipeline version', { pipelineVersion: 2 }],
		['source to a proxy', { sourcePart: 'proxy' }],
		['source to an approximate preview', { sourcePart: 'approximate' }],
		['exposure', { edit: edit({ exposure: 1.05 }) }],
		['slider that moved', { edit: edit({ contrast: 1 }) }],
		['black and white', { edit: edit({ exposure: 1 }, { grayscale: true }) }],
		['crop', { edit: edit({ exposure: 1 }, { crop: crop(10, 10) }) }],
	] as const)('changes with the %s', (_what, change) => {
		expect(thumbKey({ ...FACTS, ...change })).not.toBe(KEY)
	})

	// spec: EDIT-007.8
	it('tells crops apart that differ only in their angle or place', () => {
		const keys = [crop(10, 10), { ...crop(10, 10), angle: 1 }, { ...crop(10, 10), cx: 1 }, { ...crop(10, 10), cy: 1 }].map((each) => thumbKey({ ...FACTS, edit: edit({}, { crop: each }) }))

		expect(new Set(keys).size).toBe(4)
	})

	// spec: EDIT-007.8
	it('stays the same for anything else: the name, the flag, the stars, the order of the settings and neutral ones', () => {
		const more = { ...FACTS, baseName: 'IMG_2', flag: 'picked', rating: 5 }
		expect(thumbKey(more)).toBe(KEY)
		expect(thumbKey({ ...FACTS, edit: edit({ contrast: 0, exposure: 1 }) })).toBe(KEY)
		expect(thumbKey({ ...FACTS, edit: edit({ contrast: 5, exposure: 1 }) })).toBe(thumbKey({ ...FACTS, edit: edit({ exposure: 1, contrast: 5 }) }))
	})

	// spec: EDIT-007.8
	it('is the plain one of an unedited photo for a neutral edit and one that was reset', () => {
		const plain = thumbKey({ ...FACTS, edit: null })

		expect(thumbKey({ ...FACTS, edit: edit({ exposure: 0 }) })).toBe(plain)
		expect(thumbKey({ ...FACTS, edit: { settings: null, source: RENDERED } })).toBe(plain)
		expect(plain).not.toBe(KEY)
	})
})

describe('the preview a thumbnail is drawn from', () => {
	// spec: EDIT-007.12
	it('is the next larger one for a crop that keeps a quarter, and the largest for one that has no larger', () => {
		expect(sourceTier(LANDSCAPE, crop(3000, 2000), 256, TIERS)).toBe(1024)
		expect(sourceTier(LANDSCAPE, crop(3000, 2000), 1024, TIERS)).toBe(1024)
		expect(sourceTier(LANDSCAPE, crop(60, 40), 256, TIERS)).toBe(1024)
	})

	// spec: EDIT-007.12
	it('is the plain tile\'s without a crop, for a full one, a square one of the full height and one that cuts a little', () => {
		expect([null, fullCrop(LANDSCAPE), crop(4000, 4000), crop(4800, 3200)].map((each) => sourceTier(LANDSCAPE, each, 256, TIERS))).toEqual([256, 256, 256, 256])
		expect(sourceTier(LANDSCAPE, crop(4700, 3100), 256, TIERS)).toBe(1024)
		expect(sourceTier({ width: 4000, height: 6000 }, crop(2000, 3000), 256, TIERS)).toBe(1024)
		expect(sourceTier(LANDSCAPE, null, 1024, TIERS)).toBe(1024)
	})
})

describe('the size a thumbnail is kept in', () => {
	it('has the crop\'s shape, its short side as long as the plain preview\'s', () => {
		expect(thumbSize({ width: 512, height: 512 }, LANDSCAPE, 256)).toEqual({ width: 171, height: 171 })
		expect(thumbSize({ width: 300, height: 600 }, LANDSCAPE, 256)).toEqual({ width: 171, height: 341 })
	})

	it('is never larger than the pixels there are, and at least one pixel', () => {
		expect(thumbSize({ width: 100, height: 80 }, LANDSCAPE, 256)).toEqual({ width: 100, height: 80 })
		expect(thumbSize({ width: 2, height: 1 }, { width: 9000, height: 1 }, 256)).toEqual({ width: 1, height: 1 })
	})
})
