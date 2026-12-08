// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** A shown tree row as the WAI-ARIA tree keys see it; `parent` is null for a top row. */
export interface KeyRow {
	readonly path: string
	readonly parent: string | null
	readonly expandable: boolean
	readonly open: boolean
}

/** What a key does in a tree: move the focus, open or close a row, or nothing. */
export type TreeMove = { focus: string } | { expand: string } | { collapse: string } | null

/** The WAI-ARIA tree move of `key` on the row at `path` among the shown rows. */
export function treeMove(rows: readonly KeyRow[], path: string, key: string): TreeMove {
	const index = rows.findIndex((row) => row.path === path)
	const row = rows[index]
	if (row === undefined) {
		return null
	}
	const focus = (target: KeyRow | undefined) => (target === undefined ? null : { focus: target.path })
	switch (key) {
		case 'ArrowDown':
			return focus(rows[index + 1])
		case 'ArrowUp':
			return focus(rows[index - 1])
		case 'Home':
			return focus(rows[0])
		case 'End':
			return focus(rows.at(-1))
		case 'ArrowRight':
			if (!row.open) {
				return row.expandable ? { expand: path } : null
			}
			return rows[index + 1]?.parent === path ? focus(rows[index + 1]) : null
		case 'ArrowLeft':
			if (row.open) {
				return { collapse: path }
			}
			return row.parent === null ? null : { focus: row.parent }
		default:
			return null
	}
}
