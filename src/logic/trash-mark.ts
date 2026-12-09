// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** How a photo of a running trash run shows in the grid: waiting for its answer, the next to be answered, not moved, or held by the background delete. */
export type TrashMark = 'pending' | 'current' | 'failed' | 'queued' | 'moving'
