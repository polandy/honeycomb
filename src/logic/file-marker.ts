// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FileKind } from './pair-badge.ts'

/** The states the file marker explains, in the legend's order (GRID-001.37). */
export const MARKER_STATES = ['pair', 'keep', 'jpg', 'raw', 'queue'] as const

/** One state of the file marker. */
export type MarkerState = typeof MARKER_STATES[number]

/** The state of a picture's marker; `queued` is a RAW the Remove RAWs summary will trash. */
export function markerState(kind: FileKind, queued = false): MarkerState {
	if (queued) {
		return 'queue'
	}
	if (kind.keepRaw) {
		return 'keep'
	}
	return kind.kind === 'pair' ? 'pair' : kind.raw.present ? 'raw' : 'jpg'
}
