// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { presetFilters, switchedFocus, VIEW_PRESETS } from '../../../src/logic/browse-preset.ts'
import { DEFAULT_FILTERS } from '../../../src/logic/picture-filter.ts'

/** A photo of a folder, named for the test. */
const photo = (folder: string, name: string) => ({ folder, name })

const A1 = photo('A', 'IMG_0310')
const A2 = photo('A', 'IMG_0311')
const A3 = photo('A', 'IMG_0312')
const B1 = photo('B', 'IMG_0400')
const ORDERED = [A1, A2, A3, B1]

describe('VIEW_PRESETS', () => {
	// spec: BROWSE-002.4, GRID-002.16
	it('opens Browse with no flag chip pressed, without auto-advance, swipe or Cull finished', () => {
		expect(VIEW_PRESETS.browse).toEqual({ flags: new Set(), autoAdvance: false, swipeDecides: false, finishes: false })
	})

	// spec: BROWSE-002.6
	it('opens Cull with Picked and Unflagged, with auto-advance, swipe and Cull finished', () => {
		expect(VIEW_PRESETS.cull).toEqual({ flags: new Set(['picked', 'unflagged']), autoAdvance: true, swipeDecides: true, finishes: true })
	})

	it('gives each view the default filters with its own flags', () => {
		expect(presetFilters('browse')).toEqual({ ...DEFAULT_FILTERS, flags: new Set() })
		expect(presetFilters('cull')).toEqual(DEFAULT_FILTERS)
	})
})

describe('switchedFocus', () => {
	// spec: BROWSE-002.2
	it('keeps the focused photo while the new view shows it', () => {
		expect(switchedFocus(ORDERED, [A1, A3], A1)).toBe(A1)
	})

	// spec: BROWSE-002.3
	it('hands the focus to the next shown photo of the folder', () => {
		expect(switchedFocus(ORDERED, [A1, A3, B1], A2)).toBe(A3)
	})

	// spec: BROWSE-002.3
	it('hands the focus to the previous photo of the folder when none follows in it', () => {
		expect(switchedFocus(ORDERED, [A1, B1], A3)).toBe(A1)
	})

	it('hands the focus to the nearest shown photo of another folder when its folder shows none', () => {
		expect(switchedFocus(ORDERED, [B1], A2)).toBe(B1)
		expect(switchedFocus([B1, A1], [B1], A1)).toBe(B1)
	})

	it('gives none when the new view shows no photo', () => {
		expect(switchedFocus(ORDERED, [], A2)).toBeNull()
	})
})
