// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How many pictures one page of the move summary lists (MOVE-005.10). */
export const SUMMARY_PAGE = 200

/** The rows of the first `pages` pages, and how many the next *Show more* adds. */
export function summaryPages<T>(rows: readonly T[], pages: number, size = SUMMARY_PAGE): { shown: readonly T[], more: number } {
	const shown = rows.slice(0, pages * size)
	return { shown, more: Math.min(size, rows.length - shown.length) }
}
