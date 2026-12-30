// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How a photo of the background delete shows in the grid: waiting for its turn, the next to move, or not moved. */
export const TRASH_MARK = { queued: 'queued', moving: 'moving', failed: 'failed' } as const

/** One of the marks of `TRASH_MARK`. */
export type TrashMark = typeof TRASH_MARK[keyof typeof TRASH_MARK]
