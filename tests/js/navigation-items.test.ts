// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { pageUrl, useNavigationItems } from '../../src/folders/navigation-items.ts'

describe('useNavigationItems', () => {
	// spec: STATS-001.40
	it('lists the pages of their own, Statistics beside Similarity, each at its URL', () => {
		const items = useNavigationItems()

		expect(items.map(({ page, name, icon }) => ({ page, name, icon }))).toEqual([
			{ page: 'similarity', name: 'Similarity', icon: 'compare' },
			{ page: 'duplicates', name: 'Duplicates', icon: 'duplicates' },
			{ page: 'statistics', name: 'Statistics', icon: 'chart' },
			{ page: 'orphaned-sidecars', name: 'Orphaned sidecars', icon: 'trash' },
			{ page: 'selection-folders', name: 'Selection folders', icon: 'folders' },
		])
		expect(items[2]!.href).toBe(pageUrl('statistics'))
		expect(pageUrl('statistics')).toMatch(/\/apps\/honeycomb\/statistics$/)
	})

	// spec: XMP-009.13
	it('lists Orphaned sidecars after Statistics, at its page', () => {
		const items = useNavigationItems()

		expect(items.at(-2)).toEqual({ page: 'orphaned-sidecars', name: 'Orphaned sidecars', icon: 'trash', href: pageUrl('orphaned-sidecars') })
		expect(pageUrl('orphaned-sidecars')).toMatch(/\/apps\/honeycomb\/orphaned-sidecars$/)
	})

	// spec: SELFOLDERS-001.1
	it('lists Selection folders right after Orphaned sidecars, at its page', () => {
		expect(useNavigationItems().at(-1)).toEqual({ page: 'selection-folders', name: 'Selection folders', icon: 'folders', href: pageUrl('selection-folders') })
		expect(pageUrl('selection-folders')).toMatch(/\/apps\/honeycomb\/selection-folders$/)
	})

	// spec: DUPLICATES-004.1
	it('lists Duplicates after Similarity, at its page', () => {
		expect(useNavigationItems()[1]).toEqual({ page: 'duplicates', name: 'Duplicates', icon: 'duplicates', href: pageUrl('duplicates') })
		expect(pageUrl('duplicates')).toMatch(/\/apps\/honeycomb\/duplicates$/)
	})
})
