// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeyRow } from '../../../src/logic/tree-keys.ts'

import { describe, expect, it } from 'vitest'
import { treeMove } from '../../../src/logic/tree-keys.ts'

/** 2025 (closed), 2026 (open) with A and B, then C without subfolders. */
const ROWS: readonly KeyRow[] = [
	{ path: '/2025', parent: null, expandable: true, open: false },
	{ path: '/2026', parent: null, expandable: true, open: true },
	{ path: '/2026/A', parent: '/2026', expandable: false, open: false },
	{ path: '/2026/B', parent: '/2026', expandable: false, open: false },
	{ path: '/C', parent: null, expandable: false, open: false },
]

describe('treeMove', () => {
	it('moves down and up between the shown rows, and nowhere past the ends', () => {
		expect(treeMove(ROWS, '/2026', 'ArrowDown')).toEqual({ focus: '/2026/A' })
		expect(treeMove(ROWS, '/2026/A', 'ArrowUp')).toEqual({ focus: '/2026' })
		expect(treeMove(ROWS, '/C', 'ArrowDown')).toBeNull()
		expect(treeMove(ROWS, '/2025', 'ArrowUp')).toBeNull()
	})

	it('moves to the first and the last row with Home and End', () => {
		expect(treeMove(ROWS, '/2026/B', 'Home')).toEqual({ focus: '/2025' })
		expect(treeMove(ROWS, '/2025', 'End')).toEqual({ focus: '/C' })
	})

	it('opens a closed row with Right, then moves into its first child; a row without children does nothing', () => {
		expect(treeMove(ROWS, '/2025', 'ArrowRight')).toEqual({ expand: '/2025' })
		expect(treeMove(ROWS, '/2026', 'ArrowRight')).toEqual({ focus: '/2026/A' })
		expect(treeMove(ROWS, '/C', 'ArrowRight')).toBeNull()
	})

	it('does not move into the next row of an open row that shows no child', () => {
		const rows: KeyRow[] = [{ path: '/x', parent: null, expandable: true, open: true }, { path: '/y', parent: null, expandable: false, open: false }]
		expect(treeMove(rows, '/x', 'ArrowRight')).toBeNull()
	})

	it('closes an open row with Left, else moves to its parent; a top row goes nowhere', () => {
		expect(treeMove(ROWS, '/2026', 'ArrowLeft')).toEqual({ collapse: '/2026' })
		expect(treeMove(ROWS, '/2026/B', 'ArrowLeft')).toEqual({ focus: '/2026' })
		expect(treeMove(ROWS, '/2025', 'ArrowLeft')).toBeNull()
	})

	it('does nothing for another key or a path it does not show', () => {
		expect(treeMove(ROWS, '/2026', 'x')).toBeNull()
		expect(treeMove(ROWS, '/gone', 'ArrowDown')).toBeNull()
	})
})
