// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { countLineText, subtreeNoticeText, swipeInBrowseText, switchViewLabel, viewEntryName, viewEntryTitle, viewSwitchedText } from '../../src/browse/view-text.ts'

describe('countLineText', () => {
	// spec: BROWSE-002.4
	it('counts the photos and the decided ones', () => {
		expect(countLineText(10, 7, null)).toBe('10 photos · 7 decided')
	})

	// spec: BROWSE-002.5, GRID-002.17
	it('adds what the filter shows while it hides photos', () => {
		expect(countLineText(10, 7, 4)).toBe('10 photos · 7 decided · 4 shown')
	})

	it('counts a single photo and groups large numbers', () => {
		expect(countLineText(1, 0, null)).toBe('1 photo · 0 decided')
		expect(countLineText(12000, 1500, 0)).toBe('12,000 photos · 1,500 decided · 0 shown')
	})

	// spec: DECISIONS-002.26
	it('leaves the decided part out for a null label', () => {
		expect(countLineText(10, 7, 4, false, null)).toBe('10 photos · 4 shown')
	})

	// spec: BROWSE-005.7
	it('marks a shown count that covers only the listed sections', () => {
		expect(countLineText(48000, 18000, 312, true)).toBe('48,000 photos · 18,000 decided · 312+ shown')
	})
})

describe('subtreeNoticeText', () => {
	// spec: BROWSE-005.1
	it('says the folders of a large subtree list when scrolled to', () => {
		expect(subtreeNoticeText(48000)).toBe('48,000 photos in this subtree: each folder lists when you scroll to it.')
	})
})

describe('view texts', () => {
	// spec: BROWSE-002.2
	it('says what the switch changed', () => {
		expect(viewSwitchedText('browse')).toBe('Browse view: every photo, stays on the photo')
		expect(viewSwitchedText('cull')).toBe('Cull view: rejected hidden, goes to the next undecided photo, progress')
	})

	it('names the navigation entries, their tooltips with the key, and the other view in the loupe menu', () => {
		expect([viewEntryName('browse'), viewEntryName('cull')]).toEqual(['Browse', 'Cull'])
		expect([viewEntryTitle('browse'), viewEntryTitle('cull')]).toEqual(['Browse view (V)', 'Cull view (V)'])
		expect(switchViewLabel('browse')).toBe('Switch to Cull view')
		expect(switchViewLabel('cull')).toBe('Switch to Browse view')
	})

	// spec: BROWSE-002.11, LOUPE-002.20
	it('says that a swipe decides only in Cull', () => {
		expect(swipeInBrowseText()).toBe('Swipe up/down decides only in the Cull view. Use the buttons below.')
	})
})
