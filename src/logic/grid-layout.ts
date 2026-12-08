// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** What the grid lays out, in CSS pixels; `groups` holds each group's picture count. */
export interface GridLayoutInput {
	readonly width: number
	readonly tileSize: number
	readonly gap: number
	readonly headerHeight: number
	readonly groups: readonly number[]
	readonly showHeaders: boolean
	/** Space kept free above the first row. */
	readonly top: number
	/** The height of the name bar above each square tile, 0 without (GRID-004.4). */
	readonly nameBar: number
	/** Each group's photos not listed yet, laid out as placeholders after its tiles (BROWSE-005). */
	readonly pending?: readonly number[]
}

/** A group's header, one row of its square tiles, each with its name bar, or one of its placeholders; `first` counts pictures across groups. */
export type GridRow
	= | { readonly kind: 'header', readonly group: number, readonly top: number, readonly height: number }
		| { readonly kind: 'tiles', readonly group: number, readonly first: number, readonly count: number, readonly top: number, readonly height: number }
		| { readonly kind: 'pending', readonly group: number, readonly first: number, readonly count: number, readonly top: number, readonly height: number }

/** The rows of a virtual-scrolling grid, ordered by `top`. */
export interface GridLayout {
	readonly rows: readonly GridRow[]
	readonly totalHeight: number
	readonly columns: number
	readonly tileWidth: number
	readonly showHeaders: boolean
}

/** Lays out the groups in as many columns of stretched square tiles as fit the width. */
export function gridLayout(input: GridLayoutInput): GridLayout {
	const { width, tileSize, gap, headerHeight, groups, showHeaders } = input
	const columns = Math.max(1, Math.floor((width + gap) / (tileSize + gap)))
	const tileWidth = Math.max(0, (width - gap * (columns - 1)) / columns)
	const rows: GridRow[] = []
	let top = input.top
	const add = (row: GridRow) => {
		rows.push(row)
		top = row.top + row.height + gap
	}
	let first = 0
	groups.forEach((count, group) => {
		const pending = input.pending?.[group] ?? 0
		if (count + pending > 0 && showHeaders) {
			add({ kind: 'header', group, top, height: headerHeight })
		}
		for (let offset = 0; offset < count; offset += columns) {
			add({ kind: 'tiles', group, first: first + offset, count: Math.min(columns, count - offset), top, height: tileWidth + input.nameBar })
		}
		first += count
		for (let offset = 0; offset < pending; offset += columns) {
			add({ kind: 'pending', group, first, count: Math.min(columns, pending - offset), top, height: tileWidth + input.nameBar })
		}
	})
	const last = rows.at(-1)
	return { rows, totalHeight: last === undefined ? 0 : last.top + last.height, columns, tileWidth, showHeaders }
}

/** The rows from `start` to before `end` that cross the viewport, plus `overscan` rows on each side. */
export function visibleRows(layout: GridLayout, scrollTop: number, viewportHeight: number, overscan: number): { start: number, end: number } {
	const { rows } = layout
	const start = firstRowWhere(rows, (row) => row.top + row.height > scrollTop)
	const end = firstRowWhere(rows, (row) => row.top >= scrollTop + viewportHeight)
	return start < end
		? { start: Math.max(0, start - overscan), end: Math.min(rows.length, end + overscan) }
		: { start, end: start }
}

/** The rows to render: the visible ones with `overscan` on each side, marked `offscreen` outside the viewport, and the row of `pinned` kept. */
export function renderedRows(layout: GridLayout, scrollTop: number, viewportHeight: number, overscan: number, pinned: number | null): (GridRow & { offscreen: boolean })[] {
	const { start, end } = visibleRows(layout, scrollTop, viewportHeight, overscan)
	const shown = visibleRows(layout, scrollTop, viewportHeight, 0)
	const rows = layout.rows.slice(start, end).map((row, offset) => ({ ...row, offscreen: start + offset < shown.start || start + offset >= shown.end }))
	const pinnedRow = pinned === null ? -1 : rowOfItem(layout, pinned)
	return pinnedRow >= 0 && (pinnedRow < start || pinnedRow >= end) ? [...rows, { ...layout.rows[pinnedRow]!, offscreen: true }] : rows
}

/** The group whose header sticks at the top of the viewport; null without headers. */
export function stickyHeader(layout: GridLayout, scrollTop: number): number | null {
	if (!layout.showHeaders || layout.rows.length === 0) {
		return null
	}
	const below = firstRowWhere(layout.rows, (row) => row.top + row.height > scrollTop)
	return layout.rows[Math.min(below, layout.rows.length - 1)]!.group
}

/** The index of the row that holds the picture at `index`. */
export function rowOfItem(layout: GridLayout, index: number): number {
	const { rows } = layout
	const after = firstRowWhere(rows, (row, at) => firstItem(rows, row, at) > index)
	const row = rows[after - 1]
	if (!Number.isInteger(index) || row?.kind !== 'tiles' || index >= row.first + row.count) {
		throw new RangeError(`The grid has no picture ${index}; pass an index from 0 to the picture count minus one.`)
	}
	return after - 1
}

/** The scroll offset that shows the picture at `index`: unchanged while its row is in view, else the row centred. */
export function revealScrollTop(layout: GridLayout, index: number, scrollTop: number, viewportHeight: number): number {
	const row = layout.rows[rowOfItem(layout, index)]!
	const inView = row.top >= scrollTop && row.top + row.height <= scrollTop + viewportHeight
	return inView ? scrollTop : Math.max(0, row.top - (viewportHeight - row.height) / 2)
}

/** The scroll offset after a relayout of the same rows: the focused tile's row stays put while in view, else the top row (GRID-004.6). */
export function anchoredScrollTop(before: GridLayout, after: GridLayout, scrollTop: number, viewportHeight: number, focused: number | null): number {
	const focusedRow = focused === null ? -1 : rowOfItem(before, focused)
	const row = before.rows[focusedRow]
	const inView = row !== undefined && row.top < scrollTop + viewportHeight && row.top + row.height > scrollTop
	const anchor = inView ? focusedRow : firstRowWhere(before.rows, (candidate) => candidate.top + candidate.height > scrollTop)
	const next = after.rows[anchor] === undefined ? scrollTop : after.rows[anchor].top + scrollTop - before.rows[anchor]!.top
	return Math.max(0, Math.min(next, after.totalHeight - viewportHeight))
}

/** Where a photo sits on screen: the picture and its row's top less the scroll offset. */
export interface PlaceAnchor {
	readonly item: number
	readonly offset: number
}

/** The photo that holds the grid's place over a change of its pictures: the focused one while its row is in view, else the first at the top; null in an empty grid (BROWSE-002.2). */
export function placeAnchor(layout: GridLayout, scrollTop: number, viewportHeight: number, focused: number | null): PlaceAnchor | null {
	const { rows } = layout
	const focusedRow = focused === null ? undefined : rows[rowOfItem(layout, focused)]
	const inView = focusedRow !== undefined && focusedRow.top < scrollTop + viewportHeight && focusedRow.top + focusedRow.height > scrollTop
	const top = Math.min(firstRowWhere(rows, (row) => row.top + row.height > scrollTop), rows.length - 1)
	const item = top < 0 ? null : inView ? focused! : firstItem(rows, rows[top]!, top)
	if (item === null || item >= pictureCount(layout)) {
		return null
	}
	return { item, offset: rows[rowOfItem(layout, item)]!.top - scrollTop }
}

/** The scroll offset that puts the picture's row `offset` below the top, within the grid's ends (BROWSE-002.2). */
export function placedScrollTop(layout: GridLayout, item: number, offset: number, viewportHeight: number): number {
	const next = layout.rows[rowOfItem(layout, item)]!.top - offset
	return Math.max(0, Math.min(next, layout.totalHeight - viewportHeight))
}

/** The picture at a point of the grid's content, `gap` apart; a gap or a short row's end counts as the tile before it. */
export function tileAt(layout: GridLayout, gap: number, x: number, y: number): number | null {
	const row = layout.rows[firstRowWhere(layout.rows, (candidate) => candidate.top > y) - 1]
	if (row?.kind !== 'tiles') {
		return null
	}
	const column = Math.floor(x / (layout.tileWidth + gap))
	return row.first + Math.max(0, Math.min(row.count - 1, column))
}

/** The first picture of a row, a placeholder's the next one listed; a header's is that of the row below it. */
function firstItem(rows: readonly GridRow[], row: GridRow, at: number): number {
	return row.kind === 'header' ? firstItem(rows, rows[at + 1]!, at + 1) : row.first
}

/** The pictures the grid lays out. */
function pictureCount(layout: GridLayout): number {
	const last = layout.rows.findLast((row) => row.kind === 'tiles')
	return last?.kind === 'tiles' ? last.first + last.count : 0
}

/** The groups with placeholders within one viewport of the visible area, nearest first (BROWSE-005.2). */
export function nearPendingGroups(layout: GridLayout, scrollTop: number, viewportHeight: number): number[] {
	const bottom = scrollTop + viewportHeight
	const distances = new Map<number, number>()
	for (const row of layout.rows) {
		const distance = Math.max(0, row.top - bottom, scrollTop - (row.top + row.height))
		if (row.kind === 'pending' && distance <= viewportHeight) {
			distances.set(row.group, Math.min(distance, distances.get(row.group) ?? distance))
		}
	}
	return [...distances].sort(([, a], [, b]) => a - b).map(([group]) => group)
}

/** Whether placeholders follow the last photo, so End waits for their listing (BROWSE-005.9). */
export function pendingAfterLast(layout: GridLayout): boolean {
	return layout.rows.findLast((row) => row.kind !== 'header')?.kind === 'pending'
}

/** The index of the first row that meets a condition false for every row before it; the row count if none does. */
function firstRowWhere(rows: readonly GridRow[], meets: (row: GridRow, at: number) => boolean): number {
	let low = 0
	let high = rows.length
	while (low < high) {
		const middle = (low + high) >>> 1
		if (meets(rows[middle]!, middle)) {
			high = middle
		} else {
			low = middle + 1
		}
	}
	return low
}

/** Where the grid's focus goes from the picture at `index`: up and down keep the column, clamped to a shorter row. */
export type FocusMove = 'previous' | 'next' | 'up' | 'down' | 'first' | 'last'

/** The picture the focus moves to; it stays at either end. */
export function focusStep(layout: GridLayout, index: number, move: FocusMove): number {
	const tiles = layout.rows.filter((row) => row.kind === 'tiles')
	const count = pictureCount(layout)
	if (count === 0) {
		return index
	}
	switch (move) {
		case 'first':
			return 0
		case 'last':
			return count - 1
		case 'previous':
			return Math.max(0, index - 1)
		case 'next':
			return Math.min(count - 1, index + 1)
	}
	const at = tiles.findIndex((row) => index < row.first + row.count)
	const target = tiles[at + (move === 'down' ? 1 : -1)]
	return target === undefined ? index : target.first + Math.min(index - tiles[at]!.first, target.count - 1)
}
