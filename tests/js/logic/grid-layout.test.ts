// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { GridLayoutInput } from '../../../src/logic/grid-layout.ts'

import { describe, expect, it } from 'vitest'
import { anchoredScrollTop, focusStep, gridLayout, nearPendingGroups, pendingAfterLast, placeAnchor, placedScrollTop, renderedRows, revealScrollTop, rowOfItem, stickyHeader, tileAt, visibleRows } from '../../../src/logic/grid-layout.ts'

// Two columns of 100 px tiles with a 10 px gap, two groups of 3 and 5 pictures.
const GROUPED: GridLayoutInput = { width: 210, tileSize: 100, gap: 10, headerHeight: 30, groups: [3, 5], showHeaders: true, top: 0, nameBar: 0 }

describe('gridLayout', () => {
	it.each([
		['fits as many target-sized tiles as the width holds and stretches them', 1000, 160, 4, 6, (1000 - 5 * 4) / 6],
		['keeps one column narrower than a tile', 120, 160, 4, 1, 120],
		['fits an exact multiple without stretching', 210, 100, 10, 2, 100],
	])('%s', (_case, width, tileSize, gap, columns, tileWidth) => {
		const layout = gridLayout({ ...GROUPED, width, tileSize, gap })

		expect(layout.columns).toBe(columns)
		expect(layout.tileWidth).toBeCloseTo(tileWidth)
	})

	// spec: GRID-004.4
	it('makes every tile row taller by the name bar and leaves the headers alone', () => {
		const layout = gridLayout({ ...GROUPED, nameBar: 24 })

		expect(layout.rows.map((row) => [row.top, row.height])).toEqual([[0, 30], [40, 124], [174, 124], [308, 30], [348, 124], [482, 124], [616, 124]])
		expect(layout.tileWidth).toBe(100)
		expect(layout.totalHeight).toBe(740)
	})

	// spec: SERIES-003.18
	it('keeps the top free above the first row', () => {
		const layout = gridLayout({ ...GROUPED, groups: [3], top: 22 })

		expect(layout.rows.map((row) => row.top)).toEqual([22, 62, 172])
		expect(layout.totalHeight).toBe(272)
	})

	it('puts a header above each group and breaks rows at a group\'s end', () => {
		const layout = gridLayout(GROUPED)

		expect(layout.rows).toEqual([
			{ kind: 'header', group: 0, top: 0, height: 30 },
			{ kind: 'tiles', group: 0, first: 0, count: 2, top: 40, height: 100 },
			{ kind: 'tiles', group: 0, first: 2, count: 1, top: 150, height: 100 },
			{ kind: 'header', group: 1, top: 260, height: 30 },
			{ kind: 'tiles', group: 1, first: 3, count: 2, top: 300, height: 100 },
			{ kind: 'tiles', group: 1, first: 5, count: 2, top: 410, height: 100 },
			{ kind: 'tiles', group: 1, first: 7, count: 1, top: 520, height: 100 },
		])
		expect(layout.totalHeight).toBe(620)
	})

	it('has tile rows only without headers', () => {
		const layout = gridLayout({ ...GROUPED, groups: [3], showHeaders: false })

		expect(layout.rows).toEqual([
			{ kind: 'tiles', group: 0, first: 0, count: 2, top: 0, height: 100 },
			{ kind: 'tiles', group: 0, first: 2, count: 1, top: 110, height: 100 },
		])
		expect(layout.totalHeight).toBe(210)
	})

	it('skips an empty group', () => {
		const layout = gridLayout({ ...GROUPED, groups: [0, 1] })

		expect(layout.rows.map((row) => [row.kind, row.group])).toEqual([['header', 1], ['tiles', 1]])
	})

	it('has no rows and no height without pictures', () => {
		const layout = gridLayout({ ...GROUPED, groups: [] })

		expect(layout.rows).toEqual([])
		expect(layout.totalHeight).toBe(0)
	})
})

describe('visibleRows', () => {
	const layout = gridLayout(GROUPED)

	it.each([
		['the rows the viewport crosses', 145, 100, 0, { start: 2, end: 3 }],
		['the overscan rows on each side', 145, 100, 1, { start: 1, end: 4 }],
		['no rows before the first or after the last', 0, 1000, 5, { start: 0, end: 7 }],
		['no rows in a gap between rows', 142, 5, 0, { start: 2, end: 2 }],
		['no rows below the end', 700, 100, 0, { start: 7, end: 7 }],
	])('gives %s', (_case, scrollTop, viewportHeight, overscan, range) => {
		expect(visibleRows(layout, scrollTop, viewportHeight, overscan)).toEqual(range)
	})

	it('gives nothing for an empty grid', () => {
		expect(visibleRows(gridLayout({ ...GROUPED, groups: [] }), 0, 500, 2)).toEqual({ start: 0, end: 0 })
	})
})

describe('renderedRows', () => {
	const layout = gridLayout(GROUPED)
	const offscreen = (pinned: number | null) => renderedRows(layout, 145, 100, 1, pinned).map((row) => row.offscreen)

	it('marks the overscan rows as offscreen', () => {
		expect(offscreen(null)).toEqual([true, false, true])
	})

	it('keeps the row of a pinned picture that lies outside the rendered rows, offscreen', () => {
		const rows = renderedRows(layout, 145, 100, 1, 7)

		expect(rows.length).toBe(4)
		expect(rows.at(-1)).toMatchObject({ offscreen: true, group: 1 })
		expect(offscreen(2)).toEqual([true, false, true])
	})
})

describe('stickyHeader', () => {
	const layout = gridLayout(GROUPED)

	it.each([
		['the first group at the top', 0, 0],
		['the group whose tiles cross the top', 200, 0],
		['the next group in the gap above its header', 255, 1],
		['the last group below the end', 900, 1],
	])('sticks %s', (_case, scrollTop, group) => {
		expect(stickyHeader(layout, scrollTop)).toBe(group)
	})

	it('sticks nothing without headers', () => {
		expect(stickyHeader(gridLayout({ ...GROUPED, showHeaders: false }), 0)).toBeNull()
	})

	it('sticks nothing in an empty grid', () => {
		expect(stickyHeader(gridLayout({ ...GROUPED, groups: [] }), 0)).toBeNull()
	})
})

describe('rowOfItem', () => {
	const layout = gridLayout(GROUPED)

	it.each([[0, 1], [1, 1], [2, 2], [3, 4], [6, 5], [7, 6]])('finds item %d in row %d', (index, row) => {
		expect(rowOfItem(layout, index)).toBe(row)
	})

	it.each([-1, 8, 1.5])('rejects the item index %d', (index) => {
		expect(() => rowOfItem(layout, index)).toThrow(RangeError)
	})
})

describe('revealScrollTop', () => {
	const layout = gridLayout(GROUPED)
	const row = layout.rows[rowOfItem(layout, 7)]!

	it('keeps the scroll offset while the picture\'s row is in view', () => {
		expect(revealScrollTop(layout, 7, row.top - 10, row.height + 20)).toBe(row.top - 10)
	})

	it.each([['above', row.top + 1], ['below', row.top + row.height - 201]])('centres a row %s the viewport', (_, scrollTop) => {
		expect(revealScrollTop(layout, 7, scrollTop, 200)).toBe(row.top - (200 - row.height) / 2)
	})

	it('stops at the top of the grid', () => {
		expect(revealScrollTop(layout, 0, 500, 300)).toBe(0)
	})
})

describe('anchoredScrollTop', () => {
	const without = gridLayout(GROUPED)
	const withBar = gridLayout({ ...GROUPED, nameBar: 24 })

	// spec: GRID-004.6
	it('keeps the focused tile in its place while it is in view', () => {
		expect(anchoredScrollTop(without, withBar, 280, 200, 5)).toBe(352)
	})

	// spec: GRID-004.6
	it.each([['out of view', 0], ['none', null]])('keeps the row at the top in its place with the focused tile %s', (_case, focused) => {
		expect(anchoredScrollTop(without, withBar, 280, 200, focused)).toBe(328)
	})

	// spec: GRID-004.6
	it('stops at the end of the shorter grid', () => {
		expect(anchoredScrollTop(withBar, without, 540, 200, null)).toBe(420)
	})

	// spec: GRID-004.6
	it('stays at the top of an empty grid', () => {
		expect(anchoredScrollTop(gridLayout({ ...GROUPED, groups: [] }), gridLayout({ ...GROUPED, groups: [], nameBar: 24 }), 0, 200, null)).toBe(0)
	})
})

describe('a grid of 20,000 pictures in 100 folders', () => {
	const layout = gridLayout({ width: 1000, tileSize: 160, gap: 4, headerHeight: 40, groups: Array.from({ length: 100 }, () => 200), showHeaders: true, top: 0, nameBar: 0 })

	it('holds every picture once', () => {
		const tiles = layout.rows.filter((row) => row.kind === 'tiles')

		expect(tiles.reduce((sum, row) => sum + row.count, 0)).toBe(20_000)
		expect(layout.rows).toHaveLength(100 * (1 + Math.ceil(200 / 6)))
	})

	it('finds the row of every picture', () => {
		for (let index = 0; index < 20_000; index++) {
			const row = layout.rows[rowOfItem(layout, index)]!
			expect(row.kind === 'tiles' && row.first <= index && index < row.first + row.count).toBe(true)
		}
	})

	// spec: GRID-001.1
	it('gives the rows the viewport crosses deep down', () => {
		const scrollTop = layout.totalHeight / 2
		const { start, end } = visibleRows(layout, scrollTop, 800, 0)
		const crossing = layout.rows.flatMap((row, index) => (row.top < scrollTop + 800 && row.top + row.height > scrollTop ? [index] : []))

		expect([start, end]).toEqual([crossing[0], crossing.at(-1)! + 1])
	})
})

describe('focusStep', () => {
	// Rows: header, [0 1], [2], header, [3 4], [5 6], [7].
	const layout = gridLayout(GROUPED)

	it.each([
		['previous', 3, 2],
		['previous', 0, 0],
		['next', 2, 3],
		['next', 7, 7],
		['first', 5, 0],
		['last', 1, 7],
		['down', 1, 2],
		['down', 2, 3],
		['down', 6, 7],
		['down', 7, 7],
		['up', 3, 2],
		['up', 4, 2],
		['up', 0, 0],
	] as const)('moves %s from %i to %i, across group headers and onto shorter rows', (move, from, to) => {
		expect(focusStep(layout, from, move)).toBe(to)
	})
})

describe('tileAt', () => {
	const layout = gridLayout(GROUPED)

	// spec: GRID-003.11
	it.each([
		['a tile', 50, 50, 0],
		['the second column', 160, 50, 1],
		['the gap between columns', 105, 50, 0],
		['beside the last tile of a short row', 160, 200, 2],
		['the gap below a row', 50, 255, 2],
		['left of the grid', -5, 310, 3],
		['below the last row', 50, 900, 7],
	])('finds the picture at %s', (_, x, y, index) => {
		expect(tileAt(layout, GROUPED.gap, x, y)).toBe(index)
	})

	// spec: GRID-003.11
	it.each([['a folder header', 50, 270], ['above the grid', 50, -1]])('finds none on %s', (_, x, y) => {
		expect(tileAt(layout, GROUPED.gap, x, y)).toBeNull()
	})
})

describe('placeAnchor', () => {
	const layout = gridLayout(GROUPED)

	// spec: BROWSE-002.2
	it('anchors on the focused photo while its row is in view', () => {
		expect(placeAnchor(layout, 280, 200, 5)).toEqual({ item: 5, offset: 130 })
	})

	// spec: BROWSE-002.2
	it.each([['out of view', 0], ['none', null]])('anchors on the first photo at the top with the focused photo %s', (_case, focused) => {
		expect(placeAnchor(layout, 280, 200, focused)).toEqual({ item: 3, offset: 20 })
	})

	it('has no anchor in an empty grid', () => {
		expect(placeAnchor(gridLayout({ ...GROUPED, groups: [] }), 0, 200, null)).toBeNull()
	})
})

describe('placedScrollTop', () => {
	const layout = gridLayout(GROUPED)

	// spec: BROWSE-002.2
	it('puts the anchor photo\'s row where it was on screen in the new grid', () => {
		expect(placedScrollTop(gridLayout({ ...GROUPED, groups: [8], showHeaders: false }), 5, 130, 200)).toBe(90)
	})

	// spec: BROWSE-002.2
	it.each([['top', 0, 130, 0], ['end', 7, 0, 420]])('stops at the %s of the grid', (_case, item, offset, scrollTop) => {
		expect(placedScrollTop(layout, item, offset, 200)).toBe(scrollTop)
	})
})

// Three sections: 3 listed pictures, 5 placeholders, then 2 listed pictures; rows of 110 px with the gap.
const SECTIONED: GridLayoutInput = { ...GROUPED, groups: [3, 0, 2], pending: [0, 5, 0] }

describe('pending sections', () => {
	// spec: BROWSE-005.1
	it('lays out a section not listed yet as high as its placeholders, with its header', () => {
		const layout = gridLayout(SECTIONED)

		expect(layout.rows.map((one) => [one.kind, one.group, one.top])).toEqual([
			['header', 0, 0],
			['tiles', 0, 40],
			['tiles', 0, 150],
			['header', 1, 260],
			['pending', 1, 300],
			['pending', 1, 410],
			['pending', 1, 520],
			['header', 2, 630],
			['tiles', 2, 670],
		])
		expect(layout.rows.filter((one) => one.kind === 'pending').map((one) => one.count)).toEqual([2, 2, 1])
		expect(layout.totalHeight).toBe(770)
	})

	// spec: BROWSE-005.3
	it('keeps every row below in place when the section lists as many photos as it held', () => {
		const before = gridLayout(SECTIONED)
		const after = gridLayout({ ...SECTIONED, groups: [3, 5, 2], pending: [0, 0, 0] })

		expect(after.rows.filter((one) => one.group === 2).map((one) => one.top)).toEqual(before.rows.filter((one) => one.group === 2).map((one) => one.top))
		expect(after.totalHeight).toBe(before.totalHeight)
	})

	it('finds the pictures across a section not listed yet', () => {
		const layout = gridLayout(SECTIONED)

		expect(rowOfItem(layout, 3)).toBe(8)
		expect(tileAt(layout, 10, 5, 310)).toBeNull()
		expect(focusStep(layout, 2, 'down')).toBe(3)
		expect(focusStep(layout, 0, 'last')).toBe(4)
	})

	it('keeps the focus in a grid of placeholders only', () => {
		expect(focusStep(gridLayout({ ...SECTIONED, groups: [0, 0, 0] }), 0, 'last')).toBe(0)
	})

	it('anchors on the next photo below placeholders at the top, and on none past the last photo', () => {
		expect(placeAnchor(gridLayout(SECTIONED), 300, 200, null)).toEqual({ item: 3, offset: 370 })
		expect(placeAnchor(gridLayout({ ...SECTIONED, groups: [3, 0, 0], pending: [0, 5, 2] }), 300, 200, null)).toBeNull()
	})

	// spec: BROWSE-005.2
	it.each([
		['the section in view', 300, 200, [1]],
		['no section further than one viewport below', 0, 100, []],
		['a section within one viewport below', 60, 200, [1]],
		['a section within one viewport above', 640, 200, [1]],
	])('names %s', (_case, scrollTop, viewportHeight, groups) => {
		expect(nearPendingGroups(gridLayout(SECTIONED), scrollTop, viewportHeight)).toEqual(groups)
	})

	it('orders several pending sections by their distance to the viewport', () => {
		const layout = gridLayout({ ...SECTIONED, groups: [0, 0, 0], pending: [2, 2, 2] })

		expect(nearPendingGroups(layout, 200, 100)).toEqual([1, 2, 0])
	})

	it('tells whether placeholders follow the last photo', () => {
		expect(pendingAfterLast(gridLayout(SECTIONED))).toBe(false)
		expect(pendingAfterLast(gridLayout({ ...SECTIONED, pending: [0, 5, 4] }))).toBe(true)
		expect(pendingAfterLast(gridLayout({ ...SECTIONED, groups: [0, 0, 0] }))).toBe(true)
		expect(pendingAfterLast(gridLayout(GROUPED))).toBe(false)
	})
})
